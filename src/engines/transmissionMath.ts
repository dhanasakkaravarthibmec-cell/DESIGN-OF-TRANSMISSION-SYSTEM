import {
  ExperimentId,
  OperatingStatus,
  SimulationOutput,
} from '../types/lab';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function round(val: number, decimals = 2): number {
  if (!Number.isFinite(val)) return 0;
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

// Standard R20/R40 preferred values from PSG Design Data Book (p. 7.20 & 7.54)
const PSG_R20_SPEEDS = [
  31.5, 35.5, 40, 45, 50, 56, 63, 71, 80, 90, 100, 112, 125, 140, 160, 180,
  200, 224, 250, 280, 315, 355, 400, 450, 500, 560, 630, 710, 800, 900, 1000,
  1120, 1250, 1400, 1600, 1800, 2000, 2240, 2500, 2800, 3150,
];

function nearestPsgSpeed(val: number): number {
  return PSG_R20_SPEEDS.reduce((prev, curr) =>
    Math.abs(curr - val) < Math.abs(prev - val) ? curr : prev,
  );
}

// ============================================================================
// 1. BELT DRIVE SOLVER — PSG DESIGN DATA BOOK (p. 7.52 – 7.70)
// ============================================================================
interface PsgVBeltSection {
  label: string;
  topWidthMm: number;
  thicknessMm: number;
  minPulleyDia: number;
  powerBaseKwAt10ms: number;
  maxSingleBeltTensionN: number;
}

const PSG_VBELT_SECTIONS: Record<string, PsgVBeltSection> = {
  A: {
    label: 'Section A (13 × 8 mm)',
    topWidthMm: 13,
    thicknessMm: 8,
    minPulleyDia: 75,
    powerBaseKwAt10ms: 1.85,
    maxSingleBeltTensionN: 650,
  },
  B: {
    label: 'Section B (17 × 11 mm)',
    topWidthMm: 17,
    thicknessMm: 11,
    minPulleyDia: 125,
    powerBaseKwAt10ms: 3.65,
    maxSingleBeltTensionN: 1150,
  },
  C: {
    label: 'Section C (22 × 14 mm)',
    topWidthMm: 22,
    thicknessMm: 14,
    minPulleyDia: 200,
    powerBaseKwAt10ms: 7.4,
    maxSingleBeltTensionN: 2100,
  },
  D: {
    label: 'Section D (32 × 19 mm)',
    topWidthMm: 32,
    thicknessMm: 19,
    minPulleyDia: 355,
    powerBaseKwAt10ms: 15.8,
    maxSingleBeltTensionN: 3600,
  },
};

export function solveBeltDrive(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const beltType = String(rawParams.beltType ?? 'v-belt');
  const vSectionKey = String(rawParams.vBeltSection ?? 'B');
  const vSec = PSG_VBELT_SECTIONS[vSectionKey] ?? PSG_VBELT_SECTIONS.B;
  const P = clamp(Number(rawParams.powerKw ?? 7.5), 0.5, 45);
  const Fa = clamp(Number(rawParams.serviceFactor ?? 1.2), 1.0, 1.6); // PSG 7.53 / 7.69
  const N1 = clamp(Number(rawParams.driverRpm ?? 1440), 200, 3600);
  const d1 = clamp(Number(rawParams.d1 ?? 140), 63, 500);
  const ratio = clamp(Number(rawParams.velocityRatio ?? 2.5), 1.0, 6.0);
  const C_raw = clamp(Number(rawParams.centerDistance ?? 900), 250, 2500);
  const mu = clamp(Number(rawParams.mu ?? 0.30), 0.15, 0.55);
  const slipPct = clamp(Number(rawParams.slipPct ?? 1.5), 0, 8);
  const beltMass = clamp(Number(rawParams.beltMass ?? 0.35), 0.1, 2.0);

  const d2 = d1 * ratio;
  const minCenterDist = Math.max(1.2 * (d1 + d2) * 0.55, (d2 - d1) * 0.6 + 80);
  const C = Math.max(C_raw, minCenterDist);

  const N2_ideal = N1 / ratio;
  const N2_actual = N2_ideal * (1 - slipPct / 100);
  const v = (Math.PI * d1 * N1) / 60000; // m/s

  const sinArg = clamp((d2 - d1) / (2 * C), -0.95, 0.95);
  const theta1_rad = Math.PI - 2 * Math.asin(sinArg);
  const theta1_deg = theta1_rad * RAD2DEG;

  // PSG 7.54 / 7.68 Arc of contact correction factor Fd
  const Fd = clamp(1.25 - 0.0014 * (180 - theta1_deg), 0.69, 1.0);
  // PSG 7.60 Belt length correction factor Fc (approx around nominal standard length)
  const beltLength =
    2 * C + (Math.PI * (d1 + d2)) / 2 + Math.pow(d2 - d1, 2) / (4 * C);
  const Fc = clamp(0.85 + 0.06 * Math.log10(Math.max(beltLength / 1000, 0.5)), 0.80, 1.15);

  // Design Power per PSG 7.53 / 7.69
  const P_design = P * Fa;

  // Single V-belt kW rating (PSG 7.62–7.65 empirical fit) or Flat belt width (PSG 7.54)
  const speedRatioFactor = clamp(v / 10, 0.3, 2.4) * (1 - Math.pow(Math.max(v - 18, 0) / 30, 2) * 0.45);
  const diaPenalty = d1 < vSec.minPulleyDia ? d1 / vSec.minPulleyDia : 1.0;
  const singleBeltKw = Math.max(0.2, vSec.powerBaseKwAt10ms * speedRatioFactor * diaPenalty);

  const numBelts =
    beltType === 'v-belt'
      ? Math.max(1, Math.ceil(P_design / Math.max(singleBeltKw * Fc * Fd, 0.1)))
      : 1;

  // Flat belt required width b (mm) for 4-ply HI-SPEED duck belt (0.025 kW/mm/ply at 10 m/s, PSG 7.54)
  const flatCapPerMm = 0.025 * 4 * clamp(v / 10, 0.25, 2.2);
  const flatWidthMm = Math.max(25, Math.ceil((P_design / (Fd * flatCapPerMm)) / 5) * 5);

  const halfGrooveRad = 19 * DEG2RAD; // 38° included groove (PSG 7.58)
  const muEff = beltType === 'v-belt' ? mu / Math.sin(halfGrooveRad) : mu;

  const expFactor = Math.exp(muEff * theta1_rad);
  const Tc = beltMass * v * v; // N
  const deltaT = (1000 * P_design) / Math.max(v, 0.05); // Total driving force based on design power
  const T2_net = deltaT / Math.max(expFactor - 1, 0.05);
  const T1_net = T2_net + deltaT;
  const T1 = T1_net + Tc;
  const T2 = T2_net + Tc;
  const T0 = (T1 + T2 + 2 * Tc) / 2;

  const torqueDriver = (60000 * P) / (2 * Math.PI * N1);
  const torqueDriven = torqueDriver * ratio * (1 - slipPct / 100);
  const efficiencyPct = clamp(
    (1 - slipPct / 100) * (beltType === 'v-belt' ? 96.5 : 98.0),
    60,
    99,
  );

  const perBeltT1 = T1 / numBelts;
  const allowableSingleT =
    beltType === 'v-belt' ? vSec.maxSingleBeltTensionN : flatWidthMm * 28; // ~28 N/mm for 4-ply
  const stressRatio = Math.max(v / 30, perBeltT1 / Math.max(allowableSingleT, 100));

  let status: OperatingStatus = 'nominal';
  let statusMessage =
    beltType === 'v-belt'
      ? `● Nominal (PSG 7.58–7.70): ${numBelts} × Section ${vSectionKey} V-belt(s) selected; wrap angle θ₁ = ${theta1_deg.toFixed(1)}° and belt speed v = ${v.toFixed(2)} m/s.`
      : `● Nominal (PSG 7.52–7.57): Recommended 4-ply flat belt width b = ${flatWidthMm} mm; wrap angle θ₁ = ${theta1_deg.toFixed(1)}°.`;

  if (theta1_deg < 120 || v > 32 || (beltType === 'v-belt' && d1 < vSec.minPulleyDia * 0.85) || slipPct > 4) {
    status = 'critical';
    statusMessage =
      beltType === 'v-belt' && d1 < vSec.minPulleyDia * 0.85
        ? `✖ Critical (PSG 7.58): d₁ (${d1} mm) is below Section ${vSectionKey} minimum pulley diameter (${vSec.minPulleyDia} mm).`
        : v > 32
          ? '✖ Critical (PSG 7.54): Belt speed exceeds 32 m/s; centrifugal tension dominates.'
          : '✖ Critical: Small pulley wrap angle below 120° or excessive slip.';
  } else if (
    v > 25 ||
    theta1_deg < 140 ||
    (beltType === 'v-belt' && d1 < vSec.minPulleyDia)
  ) {
    status = 'marginal';
    statusMessage =
      beltType === 'v-belt' && d1 < vSec.minPulleyDia
        ? `▲ Marginal (PSG 7.58): d₁ (${d1} mm) < recommended min ${vSec.minPulleyDia} mm for Section ${vSectionKey}; bending fatigue elevated.`
        : '▲ Marginal: Approaching upper velocity envelope or low arc-of-contact correction Fd.';
  }

  const sweepData: Array<Record<string, number>> = [];
  for (let rpm = 400; rpm <= 2800; rpm += 300) {
    const vs = (Math.PI * d1 * rpm) / 60000;
    const tcs = beltMass * vs * vs;
    const maxNetT1 = Math.max(vSec.maxSingleBeltTensionN - tcs, 50);
    const maxDeltaT = maxNetT1 * (1 - 1 / expFactor);
    const pCap = (maxDeltaT * vs * numBelts) / 1000;
    sweepData.push({
      speedRpm: rpm,
      beltVelocity: round(vs, 2),
      centrifugalTension: round(tcs, 1),
      powerCapacityKw: round(pCap, 2),
    });
  }

  return {
    status,
    statusMessage,
    metrics: [
      { key: 'v', label: 'Belt Velocity', symbol: 'v', value: v.toFixed(2), numericValue: round(v, 2), unit: 'm/s', status: v > 30 ? 'critical' : v > 25 ? 'marginal' : 'nominal' },
      { key: 'Pd', label: 'Design Power', symbol: 'P_d', value: P_design.toFixed(2), numericValue: round(P_design, 2), unit: 'kW' },
      { key: 'nb', label: beltType === 'v-belt' ? `Belts (Sec ${vSectionKey})` : 'Flat Belt Width', symbol: beltType === 'v-belt' ? 'n_b' : 'b', value: beltType === 'v-belt' ? String(numBelts) : String(flatWidthMm), numericValue: beltType === 'v-belt' ? numBelts : flatWidthMm, unit: beltType === 'v-belt' ? 'belts' : 'mm' },
      { key: 'T1', label: 'Tight Side Tension', symbol: 'T₁', value: T1.toFixed(1), numericValue: round(T1, 1), unit: 'N' },
      { key: 'T2', label: 'Slack Side Tension', symbol: 'T₂', value: T2.toFixed(1), numericValue: round(T2, 1), unit: 'N' },
      { key: 'Tc', label: 'Centrifugal Tension', symbol: 'Tc', value: Tc.toFixed(1), numericValue: round(Tc, 1), unit: 'N' },
      { key: 'theta1', label: 'Wrap Angle (θ₁)', symbol: 'Fd=' + Fd.toFixed(2), value: theta1_deg.toFixed(1), numericValue: round(theta1_deg, 1), unit: 'deg', status: theta1_deg < 120 ? 'critical' : 'nominal' },
      { key: 'L', label: 'Pitch Belt Length', symbol: 'L', value: beltLength.toFixed(0), numericValue: round(beltLength, 0), unit: 'mm' },
    ],
    equations: [
      {
        title: 'PSG Design Power & Correction Factors (PSG 7.53, 7.68)',
        formula: 'P_d = P · Fa,   Fd = arc correction,   Fc = length correction',
        substitution: `P_d = ${P.toFixed(1)} × ${Fa.toFixed(2)} = ${P_design.toFixed(2)} kW,  Fd = ${Fd.toFixed(2)},  Fc = ${Fc.toFixed(2)}`,
        result: `${P_design.toFixed(2)} kW`,
        unit: 'kW',
      },
      {
        title: beltType === 'v-belt' ? `Number of V-Belts Required (PSG 7.62–7.70)` : `Flat Belt Width Sizing (PSG 7.54)`,
        formula:
          beltType === 'v-belt'
            ? 'n_b = ceil( P_d / (P_rating · Fc · Fd) )'
            : 'b = P_d / (Fd · Rating_per_mm_ply · plies)',
        substitution:
          beltType === 'v-belt'
            ? `n_b = ceil(${P_design.toFixed(2)} / (${singleBeltKw.toFixed(2)} × ${Fc.toFixed(2)} × ${Fd.toFixed(2)}))`
            : `b = ${P_design.toFixed(2)} / (${Fd.toFixed(2)} × ${flatCapPerMm.toFixed(3)})`,
        result: beltType === 'v-belt' ? `${numBelts} belts (Sec ${vSectionKey})` : `${flatWidthMm} mm (4-ply)`,
        unit: beltType === 'v-belt' ? 'belts' : 'mm',
      },
      {
        title: 'Belt Velocity & Centrifugal Tension',
        formula: 'v = (π · d₁ · N₁) / 60,000,   Tc = m · v²',
        substitution: `v = (π × ${d1} × ${N1}) / 60,000 = ${v.toFixed(2)} m/s,  Tc = ${beltMass.toFixed(2)} × (${v.toFixed(2)})²`,
        result: `Tc = ${Tc.toFixed(1)} N`,
        unit: 'N',
      },
      {
        title: 'Modified Capstan Tensions & Pitch Length',
        formula: '(T₁ − Tc) / (T₂ − Tc) = exp(μ_eff · θ₁),   L = 2C + π(d₁+d₂)/2 + (d₂−d₁)²/(4C)',
        substitution: `ΔT = ${deltaT.toFixed(1)} N,  θ₁ = ${theta1_deg.toFixed(1)}°,  T₀ = ${T0.toFixed(1)} N`,
        result: `T₁ = ${T1.toFixed(1)} N, T₂ = ${T2.toFixed(1)} N, L = ${beltLength.toFixed(0)} mm`,
        unit: 'N',
      },
    ],
    derivedRow: {
      beltType: beltType === 'v-belt' ? `V-Belt (Sec ${vSectionKey})` : 'Flat Belt (4-ply)',
      powerKw: round(P, 2),
      serviceFactor: round(Fa, 2),
      driverRpm: round(N1, 0),
      d1: round(d1, 0),
      d2: round(d2, 0),
      centerDistance: round(C, 0),
      slipPct: round(slipPct, 2),
      beltVelocity: round(v, 2),
      wrapAngleDeg: round(theta1_deg, 1),
      designPowerKw: round(P_design, 2),
      beltsOrWidth: beltType === 'v-belt' ? numBelts : flatWidthMm,
      centrifugalT: round(Tc, 1),
      tightT1: round(T1, 1),
      slackT2: round(T2, 1),
      drivenRpm: round(N2_actual, 1),
      torqueDriven: round(torqueDriven, 2),
      beltLength: round(beltLength, 0),
      efficiencyPct: round(efficiencyPct, 1),
    },
    kinematics: {
      driverRpm: N1,
      drivenRpm: N2_actual,
      speedRatio: ratio,
      powerKw: P,
      efficiencyPct,
      loadStressRatio: stressRatio,
      extra: { d1, d2, centerDistance: C, T1, T2, Tc, beltType },
    },
    parametricSeries: {
      title: 'Centrifugal Tension & Multi-Belt Power Capacity vs. Driver Speed (PSG 7.62)',
      xLabel: 'Driver Speed',
      xUnit: 'rpm',
      y1Label: 'Power Capacity',
      y1Unit: 'kW',
      y2Label: 'Centrifugal Tension',
      y2Unit: 'N',
      data: sweepData,
    },
  };
}

// ============================================================================
// 2. SPUR & HELICAL GEAR SOLVER — PSG DESIGN DATA BOOK (p. 8.1 – 8.51)
// ============================================================================
interface PsgGearMaterial {
  name: string;
  sigmaB: number; // PSG 8.18 allowable bending stress [σ_b] MPa
  sigmaC: number; // PSG 8.16 allowable surface contact stress [σ_c] MPa
  bhn: number;
}

const PSG_GEAR_MATERIALS: Record<string, PsgGearMaterial> = {
  c45: { name: 'C45 Steel (Hardened & Tempered, PSG 8.16)', sigmaB: 140, sigmaC: 500, bhn: 220 },
  alloy: { name: '40Ni2Cr1Mo28 Alloy Steel (PSG 8.18)', sigmaB: 260, sigmaC: 750, bhn: 320 },
  case: { name: '15Ni2Cr1Mo15 Case-Hardened (PSG 8.16)', sigmaB: 320, sigmaC: 950, bhn: 550 },
};

export function solveSpurHelicalGear(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const gearType = String(rawParams.gearType ?? 'helical');
  const betaDeg = gearType === 'helical' ? clamp(Number(rawParams.helixAngle ?? 20), 10, 35) : 0;
  const betaRad = betaDeg * DEG2RAD;
  const P = clamp(Number(rawParams.powerKw ?? 12), 1, 80);
  const N1 = clamp(Number(rawParams.pinionRpm ?? 1440), 300, 3000);
  const z1 = Math.round(clamp(Number(rawParams.z1 ?? 20), 14, 40));
  const ratio = clamp(Number(rawParams.gearRatio ?? 3.0), 1.2, 6.5);
  const mn = clamp(Number(rawParams.moduleMm ?? 4), 1.5, 16);
  const psiM = clamp(Number(rawParams.faceWidthFactor ?? 10), 6, 18);
  const matKey = String(rawParams.material ?? 'alloy');
  const mat = PSG_GEAR_MATERIALS[matKey] ?? PSG_GEAR_MATERIALS.alloy;

  const z2 = Math.max(z1 + 2, Math.round(z1 * ratio));
  const actualRatio = z2 / z1;
  const N2 = N1 / actualRatio;

  const mt = mn / Math.cos(betaRad);
  const d1 = mt * z1;
  const d2 = mt * z2;
  const centerDist = (d1 + d2) / 2;
  const b = psiM * mn;
  const psiA = b / Math.max(centerDist, 1);

  const v = (Math.PI * d1 * N1) / 60000; // m/s
  const Mt = (60000 * P) / (2 * Math.PI * N1); // N·m
  const Ft = (1000 * P) / Math.max(v, 0.05); // N
  const alphaN = 20 * DEG2RAD;
  const Fr = Ft * (Math.tan(alphaN) / Math.cos(betaRad));
  const Fa = Ft * Math.tan(betaRad);

  // PSG 8.15 – 8.16 Load & Dynamic Load Factors (k * kd)
  const kLoad = 1.15; // Load concentration factor k (PSG 8.15)
  const kdDyn = v <= 3 ? 1.15 : v <= 8 ? 1.25 : v <= 15 ? 1.35 : 1.50; // Dynamic load factor kd (PSG 8.16)
  const kkd = kLoad * kdDyn;
  const MtDesign = Mt * kkd; // Design torque [Mt] in N·m

  // PSG 8.13 Minimum Center Distance Criterion
  const E_steel = 2.15e5; // MPa (PSG 8.13)
  const cCoeff = gearType === 'helical' ? 0.70 : 0.74;
  const aMinPsg =
    (actualRatio + 1) *
    Math.cbrt(
      Math.pow(cCoeff / mat.sigmaC, 2) *
        ((E_steel * (MtDesign * 1000)) / (actualRatio * Math.max(psiA, 0.15))),
    );

  // PSG 8.13 Induced Surface Contact Stress σ_c (MPa)
  const sigmaC_induced =
    cCoeff *
    ((actualRatio + 1) / Math.max(centerDist, 1)) *
    Math.sqrt(((actualRatio + 1) / (actualRatio * Math.max(b, 1))) * E_steel * (MtDesign * 1000));

  // Virtual teeth & PSG Form Factor y_v (PSG 8.18 / Lewis y)
  const zv1 = z1 / Math.pow(Math.cos(betaRad), 3);
  const yv = Math.max(0.05, 0.154 - 0.912 / zv1);
  const Y = Math.PI * yv;

  // PSG 8.13A Induced Bending Stress σ_b (MPa)
  const bFactor = gearType === 'helical' ? 0.7 : 1.0;
  const sigmaB_induced =
    (bFactor * (actualRatio + 1) * (MtDesign * 1000)) /
    Math.max(centerDist * mn * b * yv, 1);

  // PSG 8.50 – 8.51 Lewis Beam Strength Fb & Buckingham Wear Strength Fw
  const Kv = v <= 20 ? 6 / (6 + v) : 5.6 / (5.6 + Math.sqrt(v));
  const Feff = (1.25 * 1.25 * Ft) / Kv;
  const Fb = mat.sigmaB * b * mn * Y;
  const Q = (2 * z2) / (z1 + z2);
  const K = 0.16 * Math.pow(mat.bhn / 100, 2);
  const Fw = (d1 * b * Q * K) / Math.pow(Math.cos(betaRad), 2);

  const fsContact = mat.sigmaC / Math.max(sigmaC_induced, 1);
  const fsBending = mat.sigmaB / Math.max(sigmaB_induced, 1);
  const minFS = Math.min(fsContact, fsBending);

  let status: OperatingStatus = 'nominal';
  let statusMessage = `● Nominal (PSG 8.13–8.18): Induced σ_c (${sigmaC_induced.toFixed(0)} ≤ ${mat.sigmaC} MPa) and σ_b (${sigmaB_induced.toFixed(0)} ≤ ${mat.sigmaB} MPa); center distance a ≥ a_min.`;
  if (sigmaC_induced > mat.sigmaC || sigmaB_induced > mat.sigmaB) {
    status = 'critical';
    statusMessage =
      sigmaC_induced > mat.sigmaC
        ? `✖ Critical (PSG 8.13): Induced contact stress σ_c (${sigmaC_induced.toFixed(0)} MPa) exceeds [${mat.sigmaC} MPa]. Increase module, center distance, or grade.`
        : `✖ Critical (PSG 8.13A): Induced bending stress σ_b (${sigmaB_induced.toFixed(0)} MPa) exceeds [${mat.sigmaB} MPa].`;
  } else if (minFS < 1.25 || (z1 < 17 && gearType === 'spur')) {
    status = 'marginal';
    statusMessage =
      z1 < 17 && gearType === 'spur'
        ? '▲ Marginal (PSG 8.1): Pinion teeth < 17 for 20° spur gear risks involute undercutting.'
        : '▲ Marginal (PSG 8.13): Safety margin tight (1.0 ≤ FS < 1.25).';
  }

  const modules = [2, 2.5, 3, 4, 5, 6, 8, 10];
  const sweepData = modules.map((mod) => {
    const mtS = mod / Math.cos(betaRad);
    const d1S = mtS * z1;
    const d2S = mtS * z2;
    const aS = (d1S + d2S) / 2;
    const bS = psiM * mod;
    const scS =
      cCoeff *
      ((actualRatio + 1) / aS) *
      Math.sqrt(((actualRatio + 1) / (actualRatio * bS)) * E_steel * (MtDesign * 1000));
    const sbS = (bFactor * (actualRatio + 1) * (MtDesign * 1000)) / (aS * mod * bS * yv);
    return {
      moduleMm: mod,
      inducedContactMpa: round(scS, 1),
      inducedBendingMpa: round(sbS, 1),
    };
  });

  return {
    status,
    statusMessage,
    metrics: [
      { key: 'a', label: 'Center Distance', symbol: `a_min=${aMinPsg.toFixed(0)}`, value: centerDist.toFixed(1), numericValue: round(centerDist, 1), unit: 'mm', status: centerDist < aMinPsg ? 'critical' : 'nominal' },
      { key: 'MtDesign', label: 'Design Torque', symbol: '[M_t]', value: MtDesign.toFixed(1), numericValue: round(MtDesign, 1), unit: 'N·m' },
      { key: 'sigmaC', label: 'Induced Contact', symbol: 'σ_c', value: sigmaC_induced.toFixed(1), numericValue: round(sigmaC_induced, 1), unit: 'MPa', status: sigmaC_induced > mat.sigmaC ? 'critical' : fsContact < 1.25 ? 'marginal' : 'nominal' },
      { key: 'sigmaB', label: 'Induced Bending', symbol: 'σ_b', value: sigmaB_induced.toFixed(1), numericValue: round(sigmaB_induced, 1), unit: 'MPa', status: sigmaB_induced > mat.sigmaB ? 'critical' : fsBending < 1.25 ? 'marginal' : 'nominal' },
      { key: 'Ft', label: 'Tangential Force', symbol: 'Ft', value: Ft.toFixed(0), numericValue: round(Ft, 0), unit: 'N' },
      { key: 'Fa', label: 'Axial Thrust', symbol: 'Fa', value: Fa.toFixed(0), numericValue: round(Fa, 0), unit: 'N' },
      { key: 'Fb', label: 'Beam Strength', symbol: 'Fb', value: (Fb / 1000).toFixed(2), numericValue: round(Fb / 1000, 2), unit: 'kN' },
      { key: 'Fw', label: 'Wear Strength', symbol: 'Fw', value: (Fw / 1000).toFixed(2), numericValue: round(Fw / 1000, 2), unit: 'kN' },
    ],
    equations: [
      {
        title: 'PSG Design Torque & Minimum Center Distance (PSG 8.13, 8.15)',
        formula: '[M_t] = M_t · k · k_d,   a ≥ (i+1) · ∛((c/[σ_c])² · E·[M_t] / (i·ψ))',
        substitution: `[M_t] = ${Mt.toFixed(1)} × ${kkd.toFixed(2)} = ${MtDesign.toFixed(1)} N·m,  a_min = ${aMinPsg.toFixed(1)} mm`,
        result: `a = ${centerDist.toFixed(1)} mm (a_min = ${aMinPsg.toFixed(1)} mm)`,
        unit: 'mm',
      },
      {
        title: 'PSG Induced Surface Contact Stress (PSG 8.13)',
        formula: `σ_c = ${cCoeff.toFixed(2)} · ((i+1)/a) · √(((i+1)/(i·b)) · E · [M_t]) ≤ [σ_c]`,
        substitution: `σ_c = ${cCoeff.toFixed(2)} × (${(actualRatio + 1).toFixed(2)}/${centerDist.toFixed(1)}) × √(...)`,
        result: `${sigmaC_induced.toFixed(1)} MPa (Allowable [σ_c] = ${mat.sigmaC} MPa)`,
        unit: 'MPa',
      },
      {
        title: 'PSG Induced Tooth Root Bending Stress (PSG 8.13A)',
        formula:
          gearType === 'helical'
            ? 'σ_b = 0.7 · (i+1) · [M_t] / (a · m_n · b · y_v) ≤ [σ_b]'
            : 'σ_b = (i+1) · [M_t] / (a · m · b · y) ≤ [σ_b]',
        substitution: `y_v = ${yv.toFixed(3)} (z_v = ${zv1.toFixed(1)}),  b = ${b.toFixed(1)} mm`,
        result: `${sigmaB_induced.toFixed(1)} MPa (Allowable [σ_b] = ${mat.sigmaB} MPa)`,
        unit: 'MPa',
      },
      {
        title: 'Buckingham Wear & Lewis Beam Check (PSG 8.50–8.51)',
        formula: 'Fb = [σ_b]·b·m_n·Y,   Fw = d₁·b·Q·K / cos²β,   F_eff = 1.56·Ft / Kv',
        substitution: `F_eff = ${Feff.toFixed(0)} N,  Fb = ${(Fb / 1000).toFixed(2)} kN,  Fw = ${(Fw / 1000).toFixed(2)} kN`,
        result: `FS_c = ${fsContact.toFixed(2)}, FS_b = ${fsBending.toFixed(2)}`,
        unit: '—',
      },
    ],
    derivedRow: {
      gearType: gearType === 'helical' ? `Helical (${betaDeg}°)` : 'Spur (0°)',
      powerKw: round(P, 2),
      pinionRpm: round(N1, 0),
      z1,
      z2,
      moduleMm: round(mn, 2),
      centerDistMm: round(centerDist, 1),
      designTorqueNm: round(MtDesign, 1),
      sigmaCMpa: round(sigmaC_induced, 1),
      sigmaBMpa: round(sigmaB_induced, 1),
      tangentialForceN: round(Ft, 0),
      beamStrengthKn: round(Fb / 1000, 2),
      wearStrengthKn: round(Fw / 1000, 2),
      fsContact: round(fsContact, 2),
      fsBending: round(fsBending, 2),
    },
    kinematics: {
      driverRpm: N1,
      drivenRpm: N2,
      speedRatio: actualRatio,
      powerKw: P,
      efficiencyPct: gearType === 'helical' ? 98.2 : 98.6,
      loadStressRatio: 1 / Math.max(minFS, 0.25),
      extra: { gearType, betaDeg, z1, z2, mn, d1, d2, Ft, Fr, Fa },
    },
    parametricSeries: {
      title: 'PSG Induced Contact (σ_c) & Bending Stress (σ_b) vs. Module',
      xLabel: 'Normal Module',
      xUnit: 'mm',
      y1Label: 'Induced Stress',
      y1Unit: 'MPa',
      data: sweepData,
    },
  };
}

// ============================================================================
// 3. BEVEL & WORM GEAR SOLVER — PSG DESIGN DATA BOOK (p. 8.13, 8.38 – 8.49)
// ============================================================================
export function solveBevelWormGear(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const driveMode = String(rawParams.driveMode ?? 'worm');
  const P = clamp(Number(rawParams.powerKw ?? 5.0), 0.5, 30);
  const N1 = clamp(Number(rawParams.inputRpm ?? 1440), 200, 2400);

  if (driveMode === 'bevel') {
    const z1 = Math.round(clamp(Number(rawParams.bevelZ1 ?? 20), 14, 34));
    const ratio = clamp(Number(rawParams.bevelRatio ?? 2.5), 1.2, 5.0);
    const mt = clamp(Number(rawParams.bevelModule ?? 5), 2, 12);
    const b_raw = clamp(Number(rawParams.bevelFaceWidth ?? 38), 15, 80);

    const z2 = Math.max(z1 + 2, Math.round(z1 * ratio));
    const actualRatio = z2 / z1;
    const N2 = N1 / actualRatio;

    const delta1 = Math.atan(z1 / z2);
    const delta2 = Math.PI / 2 - delta1;
    const d1 = mt * z1;
    const d2 = mt * z2;
    const R_cone = 0.5 * mt * Math.sqrt(z1 * z1 + z2 * z2); // PSG 8.38 cone distance R
    const b = Math.min(b_raw, R_cone / 3);
    const psiY = R_cone / Math.max(b, 1); // PSG 8.13 psi_y = R/b >= 3

    const dm1 = d1 * (1 - b / (2 * R_cone));
    const mAvg = mt * (1 - b / (2 * R_cone));
    const v = (Math.PI * dm1 * N1) / 60000;
    const Mt = (60000 * P) / (2 * Math.PI * N1);
    const MtDesign = Mt * 1.4; // PSG k*kd reference
    const Ft = (1000 * P) / Math.max(v, 0.05);
    const alpha = 20 * DEG2RAD;
    const Fr = Ft * Math.tan(alpha) * Math.cos(delta1);
    const Fa = Ft * Math.tan(alpha) * Math.sin(delta1);

    // PSG 8.13 Bevel Contact Stress & 8.13A Bending Stress (Alloy steel [σ_c]=750, [σ_b]=260 MPa)
    const E_steel = 2.15e5;
    const sigmaC_allow = 750;
    const sigmaB_allow = 260;
    const sigmaC_induced =
      (0.72 / Math.max((psiY - 0.5) * R_cone, 1)) *
      Math.sqrt(
        (Math.pow(actualRatio * actualRatio + 1, 1.5) / (actualRatio * b)) *
          E_steel *
          (MtDesign * 1000),
      );

    const zv1 = z1 / Math.cos(delta1);
    const yv1 = Math.max(0.05, 0.154 - 0.912 / zv1);
    const sigmaB_induced =
      (R_cone * Math.sqrt(actualRatio * actualRatio + 1) * (MtDesign * 1000)) /
      Math.max(Math.pow(R_cone - 0.5 * b, 2) * b * mAvg * yv1, 1);

    const Fb = sigmaB_allow * b * mt * Math.PI * yv1 * (1 - b / R_cone);
    const minFS = Math.min(sigmaC_allow / sigmaC_induced, sigmaB_allow / sigmaB_induced);

    let status: OperatingStatus = 'nominal';
    let statusMessage = `● Nominal (PSG 8.13, 8.38): Cone ratio ψ_y = R/b = ${psiY.toFixed(1)} ≥ 3; σ_c = ${sigmaC_induced.toFixed(0)} MPa, σ_b = ${sigmaB_induced.toFixed(0)} MPa.`;
    if (minFS < 1.0) {
      status = 'critical';
      statusMessage = '✖ Critical (PSG 8.13): Bevel contact or bending stress exceeds allowable material limits.';
    } else if (minFS < 1.3) {
      status = 'marginal';
      statusMessage = '▲ Marginal (PSG 8.13): Tight safety margin on bevel cone teeth; increase outer module m_t.';
    }

    const sweepData = [1.5, 2, 2.5, 3, 3.5, 4, 4.5].map((r) => {
      const z2s = Math.round(z1 * r);
      const d1r = Math.atan(z1 / z2s);
      return {
        ratioOrStarts: r,
        axialThrustN: round(Ft * Math.tan(alpha) * Math.sin(d1r), 0),
        radialForceN: round(Ft * Math.tan(alpha) * Math.cos(d1r), 0),
        pitchAngleDeg: round(d1r * RAD2DEG, 1),
      };
    });

    return {
      status,
      statusMessage,
      metrics: [
        { key: 'delta1', label: 'Pitch Angle δ₁', symbol: `ψ_y=${psiY.toFixed(1)}`, value: (delta1 * RAD2DEG).toFixed(1), numericValue: round(delta1 * RAD2DEG, 1), unit: 'deg' },
        { key: 'R', label: 'Cone Distance', symbol: 'R', value: R_cone.toFixed(1), numericValue: round(R_cone, 1), unit: 'mm' },
        { key: 'sigmaC', label: 'Contact Stress', symbol: 'σ_c', value: sigmaC_induced.toFixed(1), numericValue: round(sigmaC_induced, 1), unit: 'MPa', status: sigmaC_induced > sigmaC_allow ? 'critical' : 'nominal' },
        { key: 'sigmaB', label: 'Bending Stress', symbol: 'σ_b', value: sigmaB_induced.toFixed(1), numericValue: round(sigmaB_induced, 1), unit: 'MPa', status: sigmaB_induced > sigmaB_allow ? 'critical' : 'nominal' },
        { key: 'Ft', label: 'Tangential Load', symbol: 'Ft', value: Ft.toFixed(0), numericValue: round(Ft, 0), unit: 'N' },
        { key: 'Fa', label: 'Pinion Thrust', symbol: 'Fa₁', value: Fa.toFixed(0), numericValue: round(Fa, 0), unit: 'N' },
        { key: 'Fb', label: 'Beam Strength', symbol: 'Fb', value: (Fb / 1000).toFixed(2), numericValue: round(Fb / 1000, 2), unit: 'kN' },
        { key: 'FS', label: 'Safety Factor', symbol: 'FS', value: minFS.toFixed(2), numericValue: round(minFS, 2), unit: '—', status: minFS < 1 ? 'critical' : minFS < 1.3 ? 'marginal' : 'nominal' },
      ],
      equations: [
        {
          title: 'PSG Bevel Cone Distance & Angle (PSG 8.38)',
          formula: 'δ₁ = arctan(z₁ / z₂),   R = 0.5 · m_t · √(z₁² + z₂²),   ψ_y = R / b ≥ 3',
          substitution: `δ₁ = ${(delta1 * RAD2DEG).toFixed(1)}°, R = ${R_cone.toFixed(1)} mm, ψ_y = ${psiY.toFixed(2)}`,
          result: `R = ${R_cone.toFixed(1)} mm, m_av = ${mAvg.toFixed(2)} mm`,
          unit: 'mm',
        },
        {
          title: 'PSG Induced Contact & Bending Stresses (PSG 8.13, 8.13A)',
          formula: 'σ_c = [0.72 / ((ψ_y − 0.5)R)] · √(√(i²+1)³ · E · [M_t] / (i·b))',
          substitution: `[M_t] = ${MtDesign.toFixed(1)} N·m,  σ_c = ${sigmaC_induced.toFixed(1)} MPa,  σ_b = ${sigmaB_induced.toFixed(1)} MPa`,
          result: `σ_c ≤ ${sigmaC_allow} MPa, σ_b ≤ ${sigmaB_allow} MPa (FS = ${minFS.toFixed(2)})`,
          unit: 'MPa',
        },
        {
          title: 'Bevel Bearing Force Components (PSG 8.40)',
          formula: 'Fr = Ft·tan(20°)·cos(δ₁),   Fa = Ft·tan(20°)·sin(δ₁)',
          substitution: `Ft = ${Ft.toFixed(0)} N, δ₁ = ${(delta1 * RAD2DEG).toFixed(1)}°`,
          result: `Fr = ${Fr.toFixed(0)} N, Fa = ${Fa.toFixed(0)} N`,
          unit: 'N',
        },
      ],
      derivedRow: {
        driveMode: 'Straight Bevel (90°)',
        powerKw: round(P, 2),
        inputRpm: round(N1, 0),
        z1OrStarts: z1,
        z2,
        moduleMm: round(mt, 1),
        pitchOrLeadDeg: round(delta1 * RAD2DEG, 1),
        centerOrConeMm: round(R_cone, 1),
        outputRpm: round(N2, 1),
        efficiencyPct: 97.5,
        heatLossW: round(1000 * P * 0.025, 0),
        statusFlag: minFS >= 1.3 ? 'Safe (PSG)' : minFS >= 1.0 ? 'Marginal' : 'Overstressed',
      },
      kinematics: {
        driverRpm: N1,
        drivenRpm: N2,
        speedRatio: actualRatio,
        powerKw: P,
        efficiencyPct: 97.5,
        loadStressRatio: 1 / Math.max(minFS, 0.25),
        extra: { driveMode: 'bevel', z1, z2, delta1Deg: delta1 * RAD2DEG, d1, d2 },
      },
      parametricSeries: {
        title: 'Bevel Axial & Radial Bearing Thrust vs. Gear Ratio (PSG 8.40)',
        xLabel: 'Gear Ratio',
        xUnit: 'i',
        y1Label: 'Axial Thrust (Fa₁)',
        y1Unit: 'N',
        y2Label: 'Radial Force (Fr₁)',
        y2Unit: 'N',
        data: sweepData,
      },
    };
  }

  // WORM & WORM WHEEL SOLVER (PSG 8.43 – 8.49)
  const z1 = Math.round(clamp(Number(rawParams.wormStarts ?? 2), 1, 6));
  const z2 = Math.round(clamp(Number(rawParams.wormWheelTeeth ?? 40), 20, 80));
  const mx = clamp(Number(rawParams.wormModule ?? 5), 2, 16);
  const q = clamp(Number(rawParams.diameterFactor ?? 10), 8, 16);
  const muInput = clamp(Number(rawParams.wormMu ?? 0.045), 0.015, 0.12);

  const ratio = z2 / z1;
  const N2 = N1 / ratio;
  const d1 = q * mx;
  const d2 = z2 * mx;
  const centerDist = (mx * (q + z2)) / 2;

  const leadRad = Math.atan(z1 / q); // γ in PSG 8.43
  const leadDeg = leadRad * RAD2DEG;
  const frictionRad = Math.atan(muInput);
  const frictionDeg = frictionRad * RAD2DEG;

  const alphaN = 20 * DEG2RAD;
  const etaFrac = clamp(
    (Math.cos(alphaN) - muInput * Math.tan(leadRad)) /
      (Math.cos(alphaN) + muInput / Math.tan(leadRad)),
    0.25,
    0.96,
  );
  const efficiencyPct = etaFrac * 100;
  const selfLocking = leadDeg <= frictionDeg;

  const rubbingVelocity = (Math.PI * d1 * N1) / (60000 * Math.cos(leadRad));
  const heatLossW = 1000 * P * (1 - etaFrac);
  const T1 = (60000 * P) / (2 * Math.PI * N1);
  const T2 = T1 * ratio * etaFrac;
  const Mt2Design = T2 * 1.15; // Design wheel torque [Mt2] (PSG 8.45)

  // PSG 8.44 Minimum Center Distance for CuSn12 Phosphor Bronze ([σ_c] = 180 MPa)
  const sigmaC_bronze = 180;
  const aMinWorm =
    (z2 / q + 1) *
    Math.cbrt(
      Math.pow(540 / (sigmaC_bronze * (z2 / q)), 2) * Mt2Design,
    );

  // PSG 8.48 Thermal Cooling Area Check: Q_gen = K_t * A * (T_oil - T_amb)
  const Kt = 16; // W / (m^2 K) natural convection (PSG 8.48)
  const deltaT = 50; // K max rise (e.g., 85°C oil - 35°C ambient)
  const requiredAreaM2 = heatLossW / (Kt * deltaT);

  let status: OperatingStatus = 'nominal';
  let statusMessage = selfLocking
    ? `● Nominal (PSG 8.43–8.48, Self-Locking): γ=${leadDeg.toFixed(1)}° ≤ φ=${frictionDeg.toFixed(1)}°; Center dist a=${centerDist.toFixed(0)} mm (a_min=${aMinWorm.toFixed(0)} mm).`
    : `● Nominal (PSG 8.43–8.48, Overhauling): Multi-start η=${efficiencyPct.toFixed(1)}%; Cooling area req. ${requiredAreaM2.toFixed(2)} m².`;

  if (centerDist < aMinWorm || efficiencyPct < 55 || heatLossW > 3500) {
    status = 'critical';
    statusMessage =
      centerDist < aMinWorm
        ? `✖ Critical (PSG 8.44): Center distance a (${centerDist.toFixed(1)} mm) < bronze wear minimum a_min (${aMinWorm.toFixed(1)} mm).`
        : '✖ Critical (PSG 8.48): High thermal loss requires forced fan/water oil cooling.';
  } else if (efficiencyPct < 70 || heatLossW > 2000) {
    status = 'marginal';
    statusMessage = '▲ Marginal (PSG 8.48): Moderate sliding heat loss; verify finned sump area ≥ A_req.';
  }

  const sweepData = [1, 2, 3, 4, 5, 6].map((starts) => {
    const lRad = Math.atan(starts / q);
    const eFrac = clamp(
      (Math.cos(alphaN) - muInput * Math.tan(lRad)) /
        (Math.cos(alphaN) + muInput / Math.tan(lRad)),
      0.2,
      0.96,
    );
    return {
      ratioOrStarts: starts,
      efficiencyPct: round(eFrac * 100, 1),
      heatLossKw: round(P * (1 - eFrac), 2),
      leadAngleDeg: round(lRad * RAD2DEG, 1),
    };
  });

  return {
    status,
    statusMessage,
    metrics: [
      { key: 'ratio', label: 'Gear Ratio', symbol: 'i', value: `${ratio.toFixed(1)}:1`, numericValue: round(ratio, 1), unit: '—' },
      { key: 'lambda', label: 'Lead Angle', symbol: 'γ', value: leadDeg.toFixed(2), numericValue: round(leadDeg, 2), unit: 'deg' },
      { key: 'eta', label: 'Mesh Efficiency', symbol: 'η', value: efficiencyPct.toFixed(1), numericValue: round(efficiencyPct, 1), unit: '%', status: efficiencyPct < 55 ? 'critical' : efficiencyPct < 70 ? 'marginal' : 'nominal' },
      { key: 'a', label: 'Center Distance', symbol: `a_min=${aMinWorm.toFixed(0)}`, value: centerDist.toFixed(1), numericValue: round(centerDist, 1), unit: 'mm', status: centerDist < aMinWorm ? 'critical' : 'nominal' },
      { key: 'vs', label: 'Rubbing Speed', symbol: 'v_s', value: rubbingVelocity.toFixed(2), numericValue: round(rubbingVelocity, 2), unit: 'm/s' },
      { key: 'heat', label: 'Heat Loss', symbol: 'Q_loss', value: heatLossW.toFixed(0), numericValue: round(heatLossW, 0), unit: 'W', status: heatLossW > 3500 ? 'critical' : heatLossW > 2000 ? 'marginal' : 'nominal' },
      { key: 'area', label: 'Cooling Area', symbol: 'A_req', value: requiredAreaM2.toFixed(2), numericValue: round(requiredAreaM2, 2), unit: 'm²' },
      { key: 'lock', label: 'Self-Locking', symbol: 'γ ≤ φ', value: selfLocking ? 'Yes' : 'No', numericValue: selfLocking ? 1 : 0, unit: `φ=${frictionDeg.toFixed(1)}°` },
    ],
    equations: [
      {
        title: 'PSG Worm Lead Angle & Minimum Center Distance (PSG 8.43–8.44)',
        formula: 'γ = arctan(z₁ / q),   a_min = (z₂/q + 1) · ∛((540 / ([σ_c]·(z₂/q)))² · [M_t2])',
        substitution: `γ = arctan(${z1}/${q}) = ${leadDeg.toFixed(2)}°,  [σ_c] = ${sigmaC_bronze} MPa,  [M_t2] = ${Mt2Design.toFixed(1)} N·m`,
        result: `a = ${centerDist.toFixed(1)} mm (a_min = ${aMinWorm.toFixed(1)} mm)`,
        unit: 'mm',
      },
      {
        title: 'PSG Worm Mesh Efficiency & Self-Locking Check (PSG 8.46)',
        formula: 'η = (cos α_n − μ·tan γ) / (cos α_n + μ·cot γ)',
        substitution: `μ = ${muInput.toFixed(3)} (φ = ${frictionDeg.toFixed(1)}°),  γ = ${leadDeg.toFixed(2)}°`,
        result: `η = ${efficiencyPct.toFixed(1)}% (${selfLocking ? 'Self-Locking' : 'Overhauling'})`,
        unit: '%',
      },
      {
        title: 'PSG Thermal Housing Cooling Area (PSG 8.48)',
        formula: 'Q_loss = 1000·P·(1 − η),   A_req = Q_loss / (K_t · ΔT)',
        substitution: `Q_loss = ${heatLossW.toFixed(0)} W,  K_t = 16 W/(m²·K),  ΔT = 50 K`,
        result: `A_req = ${requiredAreaM2.toFixed(2)} m²`,
        unit: 'm²',
      },
    ],
    derivedRow: {
      driveMode: 'Worm & Wheel',
      powerKw: round(P, 2),
      inputRpm: round(N1, 0),
      z1OrStarts: z1,
      z2,
      moduleMm: round(mx, 1),
      pitchOrLeadDeg: round(leadDeg, 2),
      centerOrConeMm: round(centerDist, 1),
      outputRpm: round(N2, 1),
      efficiencyPct: round(efficiencyPct, 1),
      heatLossW: round(heatLossW, 0),
      statusFlag: selfLocking ? 'Self-Locking' : 'Overhauling',
    },
    kinematics: {
      driverRpm: N1,
      drivenRpm: N2,
      speedRatio: ratio,
      powerKw: P,
      efficiencyPct,
      loadStressRatio: heatLossW / 3500,
      extra: { driveMode: 'worm', z1, z2, d1, d2, leadDeg, selfLocking: selfLocking ? 1 : 0 },
    },
    parametricSeries: {
      title: 'PSG Worm Mesh Efficiency & Thermal Loss vs. Starts (z₁)',
      xLabel: 'Worm Starts',
      xUnit: 'starts',
      y1Label: 'Efficiency',
      y1Unit: '%',
      y2Label: 'Heat Loss',
      y2Unit: 'kW',
      data: sweepData,
    },
  };
}

// ============================================================================
// 4. MULTI-SPEED GEAR BOX SOLVER — PSG DESIGN DATA BOOK (p. 7.20 – 7.36)
// ============================================================================
const PSG_STANDARD_PHI = [1.06, 1.12, 1.26, 1.41, 1.58, 1.78, 2.0];

export function solveGearBox(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const speedsCount = Number(rawParams.speedsCount ?? 6) as 4 | 6 | 9 | 12;
  const nMin = clamp(Number(rawParams.nMin ?? 100), 31.5, 500);
  const nMax = clamp(Number(rawParams.nMax ?? 1000), nMin + 150, 3150);
  const P = clamp(Number(rawParams.powerKw ?? 5.5), 1, 30);
  const nMotor = clamp(Number(rawParams.motorRpm ?? 1440), 720, 2880);
  const moduleMm = clamp(Number(rawParams.moduleMm ?? 3.0), 1.5, 6.0);
  const activeStep = Math.round(clamp(Number(rawParams.activeStep ?? 3), 1, speedsCount));

  const phiExact = Math.pow(nMax / nMin, 1 / (speedsCount - 1));
  const phiPreferred = PSG_STANDARD_PHI.reduce((prev, curr) =>
    Math.abs(curr - phiExact) < Math.abs(prev - phiExact) ? curr : prev,
  );

  // PSG 7.20 Standard R20/R40 Spindle Speeds vs Exact Geometric Progression
  const speeds: number[] = [];
  const psgStandardSpeeds: number[] = [];
  const torques: number[] = [];
  for (let k = 0; k < speedsCount; k++) {
    const nk = nMin * Math.pow(phiExact, k);
    const stdN = nearestPsgSpeed(nk);
    speeds.push(round(nk, 1));
    psgStandardSpeeds.push(stdN);
    torques.push(round((60000 * P) / (2 * Math.PI * stdN), 1));
  }

  const rangeRatio = nMax / nMin;
  const structuralFormula =
    speedsCount === 4
      ? '2(1) × 2(2)'
      : speedsCount === 6
        ? '3(1) × 2(3)'
        : speedsCount === 9
          ? '3(1) × 3(3)'
          : '3(1) × 2(3) × 2(6)';

  const activeSpeed = psgStandardSpeeds[activeStep - 1] ?? psgStandardSpeeds[0];
  const activeTorque = torques[activeStep - 1] ?? torques[0];
  const overallRatio = nMotor / activeSpeed;

  // PSG 7.21 Stage ratio check: i_min >= 0.25, i_max <= 2.0 -> stage span <= 8
  const zMin = 18;
  const stage1Span = Math.pow(phiPreferred, speedsCount === 6 ? 2 : 1);
  const zSum = Math.round(zMin * (1 + stage1Span));
  const stageCenterDist = (moduleMm * zSum) / 2;

  const maxStepRatioExceeded =
    overallRatio > 16 || phiExact > 2.25 || stage1Span > 4.2;

  let status: OperatingStatus = 'nominal';
  let statusMessage = `● Nominal (PSG 7.20–7.25): R20 preferred step φ = ${phiPreferred} (exact ${phiExact.toFixed(3)}), standard speed N_${activeStep} = ${activeSpeed} rpm.`;
  if (maxStepRatioExceeded) {
    status = 'critical';
    statusMessage =
      '✖ Critical (PSG 7.21): Single-stage transmission ratio exceeds 1:4 reduction / 2:1 step-up limits.';
  } else if (Math.abs(phiExact - phiPreferred) > 0.12) {
    status = 'marginal';
    statusMessage = `▲ Marginal (PSG 7.20): Calculated φ (${phiExact.toFixed(3)}) deviates from standard R20 φ (${phiPreferred}); adjust N_min/N_max.`;
  }

  const sweepData = psgStandardSpeeds.map((sp, idx) => ({
    step: idx + 1,
    spindleSpeedRpm: sp,
    outputTorqueNm: torques[idx],
  }));

  return {
    status,
    statusMessage,
    metrics: [
      { key: 'phi', label: 'PSG Step Ratio', symbol: `exact ${phiExact.toFixed(2)}`, value: String(phiPreferred), numericValue: phiPreferred, unit: 'R20' },
      { key: 'range', label: 'Range Ratio', symbol: 'R_n', value: rangeRatio.toFixed(2), numericValue: round(rangeRatio, 2), unit: '—' },
      { key: 'struct', label: 'Structural Formula', symbol: 'PSG 7.21', value: structuralFormula, numericValue: speedsCount, unit: `${speedsCount} steps` },
      { key: 'activeN', label: `Step ${activeStep} (Std)`, symbol: `N_${activeStep}`, value: String(activeSpeed), numericValue: activeSpeed, unit: 'rpm' },
      { key: 'activeT', label: `Step ${activeStep} Torque`, symbol: `T_${activeStep}`, value: activeTorque.toFixed(1), numericValue: activeTorque, unit: 'N·m' },
      { key: 'ratio', label: 'Overall Ratio', symbol: 'i_tot', value: overallRatio.toFixed(2), numericValue: round(overallRatio, 2), unit: ':1' },
      { key: 'center', label: 'Stage Center Dist.', symbol: 'a', value: stageCenterDist.toFixed(1), numericValue: round(stageCenterDist, 1), unit: 'mm' },
      { key: 'zSum', label: 'Teeth Sum (Stage 1)', symbol: 'Σz', value: String(zSum), numericValue: zSum, unit: 'teeth' },
    ],
    equations: [
      {
        title: 'PSG Standard Progression Ratio & Speed Series (PSG 7.20)',
        formula: 'φ = (N_max / N_min)^(1 / (Z − 1)),   N_k = R20_nearest(N_min · φ^(k−1))',
        substitution: `φ_exact = (${nMax}/${nMin})^(1/${speedsCount - 1}) = ${phiExact.toFixed(3)} → PSG φ = ${phiPreferred}`,
        result: `Step ${activeStep}: ${activeSpeed} rpm (Exact: ${speeds[activeStep - 1]} rpm)`,
        unit: 'rpm',
      },
      {
        title: 'PSG Structural Formula & Stage Bounds (PSG 7.21)',
        formula: `Z = ${structuralFormula},   0.25 ≤ i_stage ≤ 2.0`,
        substitution: `Max stage span = φ^(${speedsCount === 6 ? 2 : 1}) = ${stage1Span.toFixed(2)} (Limit ≤ 4.0)`,
        result: `T_${activeStep} = ${activeTorque.toFixed(1)} N·m (Max @ N₁ = ${torques[0]} N·m)`,
        unit: 'N·m',
      },
      {
        title: 'Constant Shaft Center Distance (PSG 7.25)',
        formula: 'a = m · (z_a + z_b) / 2,   z_min ≥ 18',
        substitution: `a = ${moduleMm.toFixed(1)} × ${zSum} / 2`,
        result: `${stageCenterDist.toFixed(1)} mm`,
        unit: 'mm',
      },
    ],
    derivedRow: {
      speedsCount,
      structuralFormula,
      nMin,
      nMax,
      powerKw: round(P, 2),
      motorRpm: nMotor,
      activeStep,
      phiExact: round(phiExact, 3),
      phiPreferred,
      activeSpeedRpm: activeSpeed,
      activeTorqueNm: activeTorque,
      overallRatio: round(overallRatio, 2),
      centerDistMm: round(stageCenterDist, 1),
    },
    kinematics: {
      driverRpm: nMotor,
      drivenRpm: activeSpeed,
      speedRatio: overallRatio,
      powerKw: P,
      efficiencyPct: speedsCount >= 9 ? 94.5 : 96.0,
      loadStressRatio: maxStepRatioExceeded ? 1.2 : 0.65,
      extra: { speedsCount, activeStep, speeds: psgStandardSpeeds, torques, phiExact: phiPreferred },
    },
    parametricSeries: {
      title: 'PSG R20 Spindle Speed & Output Torque Across Steps',
      xLabel: 'Gear Step',
      xUnit: 'step',
      y1Label: 'Output Speed',
      y1Unit: 'rpm',
      y2Label: 'Output Torque',
      y2Unit: 'N·m',
      data: sweepData,
    },
  };
}

// ============================================================================
// 5. FRICTION CLUTCH SOLVER — PSG DESIGN DATA BOOK (p. 7.89 – 7.96)
// ============================================================================
interface PsgClutchLining {
  name: string;
  muDefault: number;
  maxPressureMpa: number;
}

const PSG_CLUTCH_LININGS: Record<string, PsgClutchLining> = {
  molded: { name: 'Molded Asbestos-Free on Cast Iron (Dry, PSG 7.91)', muDefault: 0.30, maxPressureMpa: 0.30 },
  woven: { name: 'Woven Metallic-Cotton on Steel (Dry, PSG 7.91)', muDefault: 0.38, maxPressureMpa: 0.35 },
  sintered: { name: 'Sintered Bronze on Steel (Oil-Wet, PSG 7.91)', muDefault: 0.10, maxPressureMpa: 1.00 },
};

export function solveFrictionClutch(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const clutchType = String(rawParams.clutchType ?? 'single');
  const theory = String(rawParams.theory ?? 'uniform-wear');
  const liningKey = String(rawParams.liningMaterial ?? 'molded');
  const lining = PSG_CLUTCH_LININGS[liningKey] ?? PSG_CLUTCH_LININGS.molded;
  const Ks = clamp(Number(rawParams.serviceFactor ?? 1.25), 1.0, 2.5); // PSG 7.89 service factor

  const nPairs =
    clutchType === 'single'
      ? 2
      : Math.round(clamp(Number(rawParams.frictionPairs ?? 6), 4, 12));
  const P = clamp(Number(rawParams.powerKw ?? 25), 2, 180);
  const N = clamp(Number(rawParams.shaftRpm ?? 1800), 400, 5000);
  const Ro = clamp(Number(rawParams.outerRadius ?? 130), 65, 220);
  const Ri = clamp(Number(rawParams.innerRadius ?? 75), 30, Ro - 12);
  const mu = clamp(Number(rawParams.mu ?? lining.muDefault), 0.06, 0.55);
  const W = clamp(Number(rawParams.clampingForce ?? 4500), 500, 18000);
  const engagementPct = clamp(Number(rawParams.engagementPct ?? 100), 0, 100);

  const alphaEngage = engagementPct / 100;
  const Weff = W * alphaEngage;

  // PSG 7.90 Mean Friction Radius
  const Rm =
    theory === 'uniform-wear'
      ? (Ro + Ri) / 2
      : (2 * (Math.pow(Ro, 3) - Math.pow(Ri, 3))) /
        (3 * (Math.pow(Ro, 2) - Math.pow(Ri, 2)));

  const area = Math.PI * (Ro * Ro - Ri * Ri);
  const pMean = W / area; // MPa
  const pMax =
    theory === 'uniform-wear' ? W / (2 * Math.PI * Ri * (Ro - Ri)) : pMean;

  const Tnom = (60000 * P) / (2 * Math.PI * N); // N·m
  const Treq = Tnom * Ks; // PSG 7.89 Design Torque [Mt] = Mt * Ks
  const TcapMax = (nPairs * mu * W * Rm) / 1000;
  const TcapCurrent = (nPairs * mu * Weff * Rm) / 1000;
  const Pcap = (2 * Math.PI * N * TcapCurrent) / 60000;

  const reserveFactor = TcapCurrent / Math.max(Treq, 0.1);
  const radiusRatio = Ri / Ro;
  const springCount = 6;
  const forcePerSpring = W / springCount; // PSG 7.92

  const lockFrac = TcapCurrent >= Treq ? 1.0 : TcapCurrent / Math.max(Treq, 0.1);
  const outputRpm = N * lockFrac * (alphaEngage > 0.05 ? 1 : 0);
  const slipRpm = N - outputRpm;
  const slipHeatKw = (TcapCurrent * (2 * Math.PI * slipRpm)) / 60000;

  let status: OperatingStatus = 'nominal';
  let statusMessage =
    alphaEngage < 0.99
      ? `▲ Slipping (${engagementPct.toFixed(0)}% engaged): Transmitting ${TcapCurrent.toFixed(1)} N·m (${slipHeatKw.toFixed(2)} kW slip heat).`
      : `● Nominal (PSG 7.89–7.92): T_cap (${TcapCurrent.toFixed(1)} N·m) ≥ Design Torque T_req (${Treq.toFixed(1)} N·m), p_max ≤ ${lining.maxPressureMpa} MPa.`;

  if (alphaEngage >= 0.99 && reserveFactor < 1.0) {
    status = 'critical';
    statusMessage = `✖ Critical (PSG 7.89): Clutch slips under design torque T_req = ${Treq.toFixed(1)} N·m (K_s = ${Ks}). Increase W, n, or R_o.`;
  } else if (pMax > lining.maxPressureMpa) {
    status = 'critical';
    statusMessage = `✖ Critical (PSG 7.91): Peak lining pressure (${pMax.toFixed(3)} MPa) exceeds PSG allowable limit (${lining.maxPressureMpa} MPa).`;
  } else if (alphaEngage >= 0.99 && (reserveFactor < 1.15 || pMax > lining.maxPressureMpa * 0.85)) {
    status = 'marginal';
    statusMessage = '▲ Marginal (PSG 7.91): Approaching lining contact pressure or torque design limit.';
  }

  const sweepData: Array<Record<string, number>> = [];
  for (let rRatio = 0.35; rRatio <= 0.85; rRatio += 0.05) {
    const riS = Ro * rRatio;
    const rmWear = (Ro + riS) / 2;
    const rmPress =
      (2 * (Math.pow(Ro, 3) - Math.pow(riS, 3))) /
      (3 * (Math.pow(Ro, 2) - Math.pow(riS, 2)));
    const wWear = 2 * Math.PI * lining.maxPressureMpa * riS * (Ro - riS);
    const tWearCap = (nPairs * mu * wWear * rmWear) / 1000;
    const tPressCap = (nPairs * mu * W * rmPress) / 1000;
    sweepData.push({
      radiusRatio: round(rRatio, 2),
      uniformWearTorque: round(tWearCap, 1),
      uniformPressureTorque: round(tPressCap, 1),
    });
  }

  return {
    status,
    statusMessage,
    metrics: [
      { key: 'Rm', label: 'Mean Radius', symbol: 'R_m', value: Rm.toFixed(1), numericValue: round(Rm, 1), unit: 'mm' },
      { key: 'Treq', label: 'PSG Design Torque', symbol: `K_s=${Ks}`, value: Treq.toFixed(1), numericValue: round(Treq, 1), unit: 'N·m' },
      { key: 'Tcap', label: 'Clutch Capacity', symbol: 'T_cap', value: TcapCurrent.toFixed(1), numericValue: round(TcapCurrent, 1), unit: 'N·m', status: reserveFactor < 1 ? 'critical' : 'nominal' },
      { key: 'Pcap', label: 'Power Capacity', symbol: 'P_cap', value: Pcap.toFixed(1), numericValue: round(Pcap, 1), unit: 'kW' },
      { key: 'pMax', label: 'Max Lining Press.', symbol: `[p]=${lining.maxPressureMpa}`, value: pMax.toFixed(3), numericValue: round(pMax, 3), unit: 'MPa', status: pMax > lining.maxPressureMpa ? 'critical' : pMax > lining.maxPressureMpa * 0.85 ? 'marginal' : 'nominal' },
      { key: 'ks', label: 'Design Margin', symbol: 'T_cap/T_req', value: reserveFactor.toFixed(2), numericValue: round(reserveFactor, 2), unit: '—', status: reserveFactor < 1 ? 'critical' : reserveFactor < 1.15 ? 'marginal' : 'nominal' },
      { key: 'Ws', label: 'Force / Spring (6)', symbol: 'W_s', value: forcePerSpring.toFixed(0), numericValue: round(forcePerSpring, 0), unit: 'N' },
      { key: 'Nout', label: 'Output Speed', symbol: 'N_out', value: outputRpm.toFixed(0), numericValue: round(outputRpm, 0), unit: 'rpm' },
    ],
    equations: [
      {
        title: 'PSG Design Torque & Service Factor (PSG 7.89)',
        formula: 'T_req = K_s · (60,000 · P) / (2π · N)',
        substitution: `T_req = ${Ks.toFixed(2)} × ${Tnom.toFixed(1)} N·m`,
        result: `${Treq.toFixed(1)} N·m`,
        unit: 'N·m',
      },
      {
        title:
          theory === 'uniform-wear'
            ? 'Mean Radius — Uniform Wear Theory (PSG 7.90)'
            : 'Mean Radius — Uniform Pressure Theory (PSG 7.90)',
        formula:
          theory === 'uniform-wear'
            ? 'R_m = (R_o + R_i) / 2,   p_max = W / (2π·R_i·(R_o − R_i))'
            : 'R_m = (2/3)·(R_o³ − R_i³)/(R_o² − R_i²),   p = W / (π(R_o² − R_i²))',
        substitution: `R_m = ${Rm.toFixed(2)} mm,  p_max = ${pMax.toFixed(3)} MPa (Allowable [p] = ${lining.maxPressureMpa} MPa)`,
        result: `R_m = ${Rm.toFixed(2)} mm, p_max = ${pMax.toFixed(3)} MPa`,
        unit: 'mm / MPa',
      },
      {
        title: 'Frictional Torque Capacity & Spring Load (PSG 7.91–7.92)',
        formula: 'T_cap = n · μ · W_eff · R_m / 1000,   W_spring = W / 6',
        substitution: `T_cap = ${nPairs} × ${mu.toFixed(2)} × ${Weff.toFixed(0)} × ${Rm.toFixed(2)} / 1000,  W_spring = ${W}/6`,
        result: `T_cap = ${TcapCurrent.toFixed(1)} N·m (Max @100%: ${TcapMax.toFixed(1)} N·m), W_s = ${forcePerSpring.toFixed(0)} N`,
        unit: 'N·m',
      },
    ],
    derivedRow: {
      clutchType: clutchType === 'single' ? 'Single-Plate (n=2)' : `Multi-Plate (n=${nPairs})`,
      theory: theory === 'uniform-wear' ? 'Uniform Wear' : 'Uniform Pressure',
      powerKw: round(P, 2),
      serviceFactor: round(Ks, 2),
      shaftRpm: round(N, 0),
      outerRadiusMm: round(Ro, 1),
      innerRadiusMm: round(Ri, 1),
      mu: round(mu, 2),
      clampingForceN: round(W, 0),
      engagementPct: round(engagementPct, 0),
      meanRadiusMm: round(Rm, 2),
      requiredTorqueNm: round(Treq, 1),
      torqueCapacityNm: round(TcapCurrent, 1),
      maxPressureMpa: round(pMax, 3),
      reserveFactor: round(reserveFactor, 2),
      radiusRatio: round(radiusRatio, 3),
    },
    kinematics: {
      driverRpm: N,
      drivenRpm: outputRpm,
      speedRatio: 1,
      powerKw: P,
      efficiencyPct: outputRpm > 0 ? clamp((outputRpm / N) * 100, 0, 100) : 0,
      loadStressRatio: pMax / lining.maxPressureMpa,
      extra: { clutchType, nPairs, Ro, Ri, engagementPct, TcapCurrent, Treq },
    },
    parametricSeries: {
      title: `PSG Torque Capacity vs. Radius Ratio R_i/R_o ([p]=${lining.maxPressureMpa} MPa)`,
      xLabel: 'Radius Ratio (R_i / R_o)',
      xUnit: '—',
      y1Label: 'Wear-Limited Torque',
      y1Unit: 'N·m',
      y2Label: 'Fixed-Load Torque',
      y2Unit: 'N·m',
      data: sweepData,
    },
  };
}

export function solveExperiment(
  id: ExperimentId,
  params: Record<string, number | string | boolean>,
): SimulationOutput {
  switch (id) {
    case 'belt-drives':
      return solveBeltDrive(params);
    case 'spur-helical-gear':
      return solveSpurHelicalGear(params);
    case 'bevel-worm-gear':
      return solveBevelWormGear(params);
    case 'gear-box':
      return solveGearBox(params);
    case 'friction-clutch':
      return solveFrictionClutch(params);
  }
}

export function recomputeRowFromMeasured(
  id: ExperimentId,
  currentValues: Record<string, number | string>,
  fallbackParams: Record<string, number | string | boolean>,
): Record<string, number | string> {
  const merged: Record<string, number | string | boolean> = { ...fallbackParams };

  if (id === 'belt-drives') {
    merged.powerKw = Number(currentValues.powerKw ?? merged.powerKw);
    merged.serviceFactor = Number(currentValues.serviceFactor ?? merged.serviceFactor ?? 1.2);
    merged.driverRpm = Number(currentValues.driverRpm ?? merged.driverRpm);
    merged.d1 = Number(currentValues.d1 ?? merged.d1);
    const d2 = Number(currentValues.d2 ?? Number(merged.d1) * 2.5);
    merged.velocityRatio = clamp(d2 / Math.max(Number(merged.d1), 1), 1, 6);
    merged.centerDistance = Number(currentValues.centerDistance ?? merged.centerDistance);
    merged.slipPct = Number(currentValues.slipPct ?? merged.slipPct);
  } else if (id === 'spur-helical-gear') {
    merged.powerKw = Number(currentValues.powerKw ?? merged.powerKw);
    merged.pinionRpm = Number(currentValues.pinionRpm ?? merged.pinionRpm);
    merged.z1 = Number(currentValues.z1 ?? merged.z1);
    const z2 = Number(currentValues.z2 ?? Number(merged.z1) * 3);
    merged.gearRatio = clamp(z2 / Math.max(Number(merged.z1), 1), 1.1, 7);
    merged.moduleMm = Number(currentValues.moduleMm ?? merged.moduleMm);
  } else if (id === 'bevel-worm-gear') {
    merged.powerKw = Number(currentValues.powerKw ?? merged.powerKw);
    merged.inputRpm = Number(currentValues.inputRpm ?? merged.inputRpm);
    const isBevel = String(currentValues.driveMode ?? '').toLowerCase().includes('bevel');
    merged.driveMode = isBevel ? 'bevel' : 'worm';
    if (isBevel) {
      merged.bevelZ1 = Number(currentValues.z1OrStarts ?? merged.bevelZ1);
      merged.bevelRatio = clamp(
        Number(currentValues.z2 ?? 50) / Math.max(Number(merged.bevelZ1), 1),
        1.1,
        5,
      );
      merged.bevelModule = Number(currentValues.moduleMm ?? merged.bevelModule);
    } else {
      merged.wormStarts = Number(currentValues.z1OrStarts ?? merged.wormStarts);
      merged.wormWheelTeeth = Number(currentValues.z2 ?? merged.wormWheelTeeth);
      merged.wormModule = Number(currentValues.moduleMm ?? merged.wormModule);
    }
  } else if (id === 'gear-box') {
    merged.nMin = Number(currentValues.nMin ?? merged.nMin);
    merged.nMax = Number(currentValues.nMax ?? merged.nMax);
    merged.powerKw = Number(currentValues.powerKw ?? merged.powerKw);
    merged.motorRpm = Number(currentValues.motorRpm ?? merged.motorRpm);
    merged.activeStep = Number(currentValues.activeStep ?? merged.activeStep);
    merged.speedsCount = Number(currentValues.speedsCount ?? merged.speedsCount);
  } else if (id === 'friction-clutch') {
    merged.powerKw = Number(currentValues.powerKw ?? merged.powerKw);
    merged.serviceFactor = Number(currentValues.serviceFactor ?? merged.serviceFactor ?? 1.25);
    merged.shaftRpm = Number(currentValues.shaftRpm ?? merged.shaftRpm);
    merged.outerRadius = Number(currentValues.outerRadiusMm ?? merged.outerRadius);
    merged.innerRadius = Number(currentValues.innerRadiusMm ?? merged.innerRadius);
    merged.clampingForce = Number(currentValues.clampingForceN ?? merged.clampingForce);
    merged.engagementPct = Number(currentValues.engagementPct ?? merged.engagementPct);
  }

  return solveExperiment(id, merged).derivedRow;
}
