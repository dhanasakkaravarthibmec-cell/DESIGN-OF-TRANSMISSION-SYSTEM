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

// ============================================================================
// 1. BELT DRIVE ENGINEERING SOLVER
// ============================================================================
export function solveBeltDrive(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const beltType = String(rawParams.beltType ?? 'v-belt');
  const P = clamp(Number(rawParams.powerKw ?? 7.5), 0.5, 40);
  const N1 = clamp(Number(rawParams.driverRpm ?? 1440), 200, 3600);
  const d1 = clamp(Number(rawParams.d1 ?? 140), 60, 450);
  const ratio = clamp(Number(rawParams.velocityRatio ?? 2.5), 1.0, 6.0);
  const C_raw = clamp(Number(rawParams.centerDistance ?? 900), 250, 2500);
  const mu = clamp(Number(rawParams.mu ?? 0.3), 0.1, 0.6);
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

  const halfGrooveRad = 19 * DEG2RAD; // 38 deg included V-belt groove
  const muEff = beltType === 'v-belt' ? mu / Math.sin(halfGrooveRad) : mu;

  const expFactor = Math.exp(muEff * theta1_rad);
  const Tc = beltMass * v * v; // Centrifugal tension (N)
  const deltaT = (1000 * P) / Math.max(v, 0.05); // T1 - T2 (N)

  // (T1 - Tc) / (T2 - Tc) = exp(mu_eff * theta)
  const T2_net = deltaT / Math.max(expFactor - 1, 0.05);
  const T1_net = T2_net + deltaT;
  const T1 = T1_net + Tc;
  const T2 = T2_net + Tc;
  const T0 = (T1 + T2 + 2 * Tc) / 2;

  const beltLength =
    2 * C + (Math.PI * (d1 + d2)) / 2 + Math.pow(d2 - d1, 2) / (4 * C);

  const torqueDriver = (60000 * P) / (2 * Math.PI * N1);
  const torqueDriven = torqueDriver * ratio * (1 - slipPct / 100);
  const efficiencyPct = clamp((1 - slipPct / 100) * (beltType === 'v-belt' ? 96.5 : 98.0), 60, 99);

  // Operating evaluation
  const maxSafeVelocity = 30; // m/s
  const allowableTension = beltType === 'v-belt' ? 2200 : 1800; // N reference single strand/belt
  const stressRatio = Math.max(v / maxSafeVelocity, T1 / allowableTension);

  let status: OperatingStatus = 'nominal';
  let statusMessage = '● Nominal: Wrap angle, belt speed, and tight-side tension are within safe design limits.';
  if (theta1_deg < 120 || v > 32 || T1 > allowableTension * 1.15 || slipPct > 4) {
    status = 'critical';
    statusMessage =
      v > 32
        ? '✖ Critical: Excessive centrifugal tension (v > 32 m/s) reduces net traction capacity.'
        : theta1_deg < 120
          ? '✖ Critical: Small-pulley wrap angle below 120° increases gross slip risk.'
          : '✖ Critical: Tight-side tension or slip exceeds recommended operating envelope.';
  } else if (v > 24 || T1 > allowableTension * 0.85 || theta1_deg < 140) {
    status = 'marginal';
    statusMessage = '▲ Marginal: Approaching upper belt velocity or allowable tensile limit.';
  }

  // Parametric sweep across driver speed (400 to 2800 rpm) to show centrifugal effect on net power capacity
  const sweepData: Array<Record<string, number>> = [];
  for (let rpm = 400; rpm <= 2800; rpm += 300) {
    const vs = (Math.PI * d1 * rpm) / 60000;
    const tcs = beltMass * vs * vs;
    const maxNetT1 = Math.max(allowableTension - tcs, 50);
    const maxDeltaT = maxNetT1 * (1 - 1 / expFactor);
    const pCap = (maxDeltaT * vs) / 1000;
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
      { key: 'v', label: 'Belt Velocity', symbol: 'v', value: v.toFixed(2), numericValue: round(v, 2), unit: 'm/s', status: v > 30 ? 'critical' : v > 24 ? 'marginal' : 'nominal' },
      { key: 'T1', label: 'Tight Side Tension', symbol: 'T₁', value: T1.toFixed(1), numericValue: round(T1, 1), unit: 'N', status: T1 > allowableTension ? 'critical' : 'nominal' },
      { key: 'T2', label: 'Slack Side Tension', symbol: 'T₂', value: T2.toFixed(1), numericValue: round(T2, 1), unit: 'N' },
      { key: 'Tc', label: 'Centrifugal Tension', symbol: 'Tc', value: Tc.toFixed(1), numericValue: round(Tc, 1), unit: 'N' },
      { key: 'theta1', label: 'Wrap Angle (Small)', symbol: 'θ₁', value: theta1_deg.toFixed(1), numericValue: round(theta1_deg, 1), unit: 'deg', status: theta1_deg < 120 ? 'critical' : 'nominal' },
      { key: 'N2', label: 'Driven Speed', symbol: 'N₂', value: N2_actual.toFixed(1), numericValue: round(N2_actual, 1), unit: 'rpm' },
      { key: 'L', label: 'Pitch Belt Length', symbol: 'L', value: beltLength.toFixed(1), numericValue: round(beltLength, 1), unit: 'mm' },
      { key: 'eff', label: 'Drive Efficiency', symbol: 'η', value: efficiencyPct.toFixed(1), numericValue: round(efficiencyPct, 1), unit: '%' },
    ],
    equations: [
      {
        title: 'Belt Linear Velocity',
        formula: 'v = (π · d₁ · N₁) / 60,000',
        substitution: `v = (π × ${d1.toFixed(0)} × ${N1.toFixed(0)}) / 60,000`,
        result: v.toFixed(2),
        unit: 'm/s',
      },
      {
        title: 'Arc of Contact on Smaller Pulley',
        formula: 'θ₁ = π − 2 · arcsin((d₂ − d₁) / (2C))',
        substitution: `θ₁ = π − 2 · arcsin((${d2.toFixed(0)} − ${d1.toFixed(0)}) / (2 × ${C.toFixed(0)}))`,
        result: `${theta1_rad.toFixed(3)} rad (${theta1_deg.toFixed(1)}°)`,
        unit: 'deg',
      },
      {
        title: 'Centrifugal Tension',
        formula: 'Tc = m · v²',
        substitution: `Tc = ${beltMass.toFixed(2)} × (${v.toFixed(2)})²`,
        result: Tc.toFixed(1),
        unit: 'N',
      },
      {
        title: 'Belt Tension Ratio & Tight/Slack Tensions',
        formula: '(T₁ − Tc) / (T₂ − Tc) = exp(μ_eff · θ₁),  (T₁ − T₂)·v = 1000·P',
        substitution: `exp(${muEff.toFixed(3)} × ${theta1_rad.toFixed(3)}) = ${expFactor.toFixed(2)},  ΔT = ${deltaT.toFixed(1)} N`,
        result: `T₁ = ${T1.toFixed(1)} N, T₂ = ${T2.toFixed(1)} N (T₀ = ${T0.toFixed(1)} N)`,
        unit: 'N',
      },
      {
        title: 'Open Belt Pitch Length',
        formula: 'L = 2C + π(d₁ + d₂)/2 + (d₂ − d₁)² / (4C)',
        substitution: `L = 2(${C.toFixed(0)}) + π(${d1.toFixed(0)} + ${d2.toFixed(0)})/2 + (${d2.toFixed(0)} − ${d1.toFixed(0)})²/(4×${C.toFixed(0)})`,
        result: beltLength.toFixed(1),
        unit: 'mm',
      },
    ],
    derivedRow: {
      beltType: beltType === 'v-belt' ? 'V-Belt (38°)' : 'Flat Belt',
      powerKw: round(P, 2),
      driverRpm: round(N1, 0),
      d1: round(d1, 0),
      d2: round(d2, 0),
      centerDistance: round(C, 0),
      mu: round(mu, 2),
      slipPct: round(slipPct, 2),
      beltVelocity: round(v, 2),
      wrapAngleDeg: round(theta1_deg, 1),
      centrifugalT: round(Tc, 1),
      tightT1: round(T1, 1),
      slackT2: round(T2, 1),
      drivenRpm: round(N2_actual, 1),
      torqueDriven: round(torqueDriven, 2),
      beltLength: round(beltLength, 1),
      efficiencyPct: round(efficiencyPct, 1),
    },
    kinematics: {
      driverRpm: N1,
      drivenRpm: N2_actual,
      speedRatio: ratio,
      powerKw: P,
      efficiencyPct,
      loadStressRatio: stressRatio,
      extra: {
        d1,
        d2,
        centerDistance: C,
        T1,
        T2,
        Tc,
        beltType,
      },
    },
    parametricSeries: {
      title: 'Centrifugal Tension & Power Capacity vs. Driver Speed',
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
// 2. SPUR & HELICAL GEAR ENGINEERING SOLVER
// ============================================================================
const GEAR_MATERIALS: Record<string, { name: string; sigmaB: number; bhn: number }> = {
  c45: { name: 'C45 Carbon Steel', sigmaB: 140, bhn: 220 },
  alloy: { name: '40Ni2Cr1Mo28 Alloy Steel', sigmaB: 260, bhn: 320 },
  case: { name: '20MnCr5 Case-Hardened', sigmaB: 340, bhn: 550 },
};

export function solveSpurHelicalGear(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const gearType = String(rawParams.gearType ?? 'spur');
  const betaDeg = gearType === 'helical' ? clamp(Number(rawParams.helixAngle ?? 20), 10, 35) : 0;
  const betaRad = betaDeg * DEG2RAD;
  const P = clamp(Number(rawParams.powerKw ?? 12), 1, 80);
  const N1 = clamp(Number(rawParams.pinionRpm ?? 1440), 300, 3000);
  const z1 = Math.round(clamp(Number(rawParams.z1 ?? 20), 14, 40));
  const ratio = clamp(Number(rawParams.gearRatio ?? 3.0), 1.2, 6.5);
  const mn = clamp(Number(rawParams.moduleMm ?? 4), 1.5, 12);
  const psi = clamp(Number(rawParams.faceWidthFactor ?? 10), 6, 18);
  const matKey = String(rawParams.material ?? 'alloy');
  const mat = GEAR_MATERIALS[matKey] ?? GEAR_MATERIALS.alloy;

  const z2 = Math.max(z1 + 2, Math.round(z1 * ratio));
  const actualRatio = z2 / z1;
  const N2 = N1 / actualRatio;

  const mt = mn / Math.cos(betaRad);
  const d1 = mt * z1;
  const d2 = mt * z2;
  const centerDist = (d1 + d2) / 2;
  const b = psi * mn;

  const v = (Math.PI * d1 * N1) / 60000; // m/s
  const Ft = (1000 * P) / Math.max(v, 0.05); // Tangential force (N)
  const alphaN = 20 * DEG2RAD;
  const Fr = Ft * (Math.tan(alphaN) / Math.cos(betaRad));
  const Fa = Ft * Math.tan(betaRad);

  // Barth / velocity factor and load factors
  const Kv = v <= 20 ? 6 / (6 + v) : 5.6 / (5.6 + Math.sqrt(v));
  const Ka = 1.25; // Moderate shock service factor
  const Km = 1.3; // Load distribution factor
  const Feff = (Ka * Km * Ft) / Kv;

  // Virtual teeth and Lewis form factor (20 deg full depth)
  const zv1 = z1 / Math.pow(Math.cos(betaRad), 3);
  const y = Math.max(0.05, 0.154 - 0.912 / zv1);
  const Y = Math.PI * y;

  // Beam strength (Lewis)
  const Fb = mat.sigmaB * b * mn * Y;

  // Wear strength (Buckingham)
  const Q = (2 * z2) / (z1 + z2);
  const K = 0.16 * Math.pow(mat.bhn / 100, 2);
  const Fw = (d1 * b * Q * K) / Math.pow(Math.cos(betaRad), 2);

  const fsBeam = Fb / Math.max(Feff, 1);
  const fsWear = Fw / Math.max(Feff, 1);
  const minFS = Math.min(fsBeam, fsWear);
  const torquePinion = (60000 * P) / (2 * Math.PI * N1);

  let status: OperatingStatus = 'nominal';
  let statusMessage = '● Nominal: Both Lewis beam strength and Buckingham wear strength exceed effective dynamic load (FS ≥ 1.5).';
  if (minFS < 1.0) {
    status = 'critical';
    statusMessage =
      fsWear < fsBeam
        ? '✖ Critical: Pitting / surface wear failure predicted (Wear FS < 1.0). Increase module, face width, or surface BHN.'
        : '✖ Critical: Tooth root bending failure predicted (Beam FS < 1.0). Increase normal module or upgrade steel grade.';
  } else if (minFS < 1.5 || (z1 < 17 && gearType === 'spur')) {
    status = 'marginal';
    statusMessage =
      z1 < 17 && gearType === 'spur'
        ? '▲ Marginal: Pinion teeth < 17 (20° full depth) risks involute undercutting; safety factor also tight.'
        : '▲ Marginal: Safety factor between 1.0 and 1.5; consider widening face width or increasing module.';
  }

  // Parametric sweep vs Module
  const modules = [2, 2.5, 3, 4, 5, 6, 8, 10];
  const sweepData = modules.map((mod) => {
    const mtS = mod / Math.cos(betaRad);
    const d1S = mtS * z1;
    const bS = psi * mod;
    const vS = (Math.PI * d1S * N1) / 60000;
    const ftS = (1000 * P) / Math.max(vS, 0.05);
    const kvS = vS <= 20 ? 6 / (6 + vS) : 5.6 / (5.6 + Math.sqrt(vS));
    const feffS = (Ka * Km * ftS) / kvS;
    const fbS = mat.sigmaB * bS * mod * Y;
    const fwS = (d1S * bS * Q * K) / Math.pow(Math.cos(betaRad), 2);
    return {
      moduleMm: mod,
      effectiveLoadKn: round(feffS / 1000, 2),
      beamStrengthKn: round(fbS / 1000, 2),
      wearStrengthKn: round(fwS / 1000, 2),
    };
  });

  return {
    status,
    statusMessage,
    metrics: [
      { key: 'd1', label: 'Pinion Pitch Dia.', symbol: 'd₁', value: d1.toFixed(1), numericValue: round(d1, 1), unit: 'mm' },
      { key: 'Ft', label: 'Tangential Force', symbol: 'Ft', value: Ft.toFixed(0), numericValue: round(Ft, 0), unit: 'N' },
      { key: 'Fa', label: 'Axial Thrust Force', symbol: 'Fa', value: Fa.toFixed(0), numericValue: round(Fa, 0), unit: 'N' },
      { key: 'Feff', label: 'Effective Load', symbol: 'F_eff', value: Feff.toFixed(0), numericValue: round(Feff, 0), unit: 'N' },
      { key: 'Fb', label: 'Beam Strength', symbol: 'Fb', value: (Fb / 1000).toFixed(2), numericValue: round(Fb / 1000, 2), unit: 'kN' },
      { key: 'Fw', label: 'Wear Strength', symbol: 'Fw', value: (Fw / 1000).toFixed(2), numericValue: round(Fw / 1000, 2), unit: 'kN' },
      { key: 'fsBeam', label: 'Beam Safety Factor', symbol: 'FS_b', value: fsBeam.toFixed(2), numericValue: round(fsBeam, 2), unit: '—', status: fsBeam < 1 ? 'critical' : fsBeam < 1.5 ? 'marginal' : 'nominal' },
      { key: 'fsWear', label: 'Wear Safety Factor', symbol: 'FS_w', value: fsWear.toFixed(2), numericValue: round(fsWear, 2), unit: '—', status: fsWear < 1 ? 'critical' : fsWear < 1.5 ? 'marginal' : 'nominal' },
    ],
    equations: [
      {
        title: 'Pitch Line Velocity & Tangential Load',
        formula: 'v = π · d₁ · N₁ / 60,000,   Ft = 1000 · P / v',
        substitution: `d₁ = ${d1.toFixed(1)} mm, v = ${v.toFixed(2)} m/s, Ft = 1000 × ${P.toFixed(1)} / ${v.toFixed(2)}`,
        result: `Ft = ${Ft.toFixed(0)} N (Fr = ${Fr.toFixed(0)} N, Fa = ${Fa.toFixed(0)} N)`,
        unit: 'N',
      },
      {
        title: 'Effective Dynamic Load',
        formula: 'F_eff = (Ka · Km · Ft) / Kv',
        substitution: `F_eff = (${Ka} × ${Km} × ${Ft.toFixed(0)}) / ${Kv.toFixed(3)}`,
        result: Feff.toFixed(0),
        unit: 'N',
      },
      {
        title: 'Lewis Beam Strength',
        formula: 'Fb = σ_b · b · m_n · π · (0.154 − 0.912 / z_v)',
        substitution: `Fb = ${mat.sigmaB} × ${b.toFixed(1)} × ${mn} × ${Y.toFixed(3)} (z_v = ${zv1.toFixed(1)})`,
        result: `${(Fb / 1000).toFixed(2)} kN (FS_b = ${fsBeam.toFixed(2)})`,
        unit: 'kN',
      },
      {
        title: 'Buckingham Wear Strength',
        formula: 'Fw = (d₁ · b · Q · K) / cos²β',
        substitution: `Fw = (${d1.toFixed(1)} × ${b.toFixed(1)} × ${Q.toFixed(3)} × ${K.toFixed(3)}) / cos²(${betaDeg}°)`,
        result: `${(Fw / 1000).toFixed(2)} kN (FS_w = ${fsWear.toFixed(2)})`,
        unit: 'kN',
      },
    ],
    derivedRow: {
      gearType: gearType === 'helical' ? `Helical (${betaDeg}°)` : 'Spur (0°)',
      powerKw: round(P, 2),
      pinionRpm: round(N1, 0),
      z1,
      z2,
      moduleMm: round(mn, 2),
      faceWidthMm: round(b, 1),
      d1Mm: round(d1, 1),
      centerDistMm: round(centerDist, 1),
      tangentialForceN: round(Ft, 0),
      effectiveLoadN: round(Feff, 0),
      beamStrengthKn: round(Fb / 1000, 2),
      wearStrengthKn: round(Fw / 1000, 2),
      fsBeam: round(fsBeam, 2),
      fsWear: round(fsWear, 2),
      torquePinionNm: round(torquePinion, 1),
    },
    kinematics: {
      driverRpm: N1,
      drivenRpm: N2,
      speedRatio: actualRatio,
      powerKw: P,
      efficiencyPct: gearType === 'helical' ? 98.2 : 98.6,
      loadStressRatio: 1 / Math.max(minFS, 0.25),
      extra: {
        gearType,
        betaDeg,
        z1,
        z2,
        mn,
        d1,
        d2,
        Ft,
        Fr,
        Fa,
      },
    },
    parametricSeries: {
      title: 'Beam Strength, Wear Strength & Effective Load vs. Module',
      xLabel: 'Normal Module',
      xUnit: 'mm',
      y1Label: 'Force / Strength',
      y1Unit: 'kN',
      data: sweepData,
    },
  };
}

// ============================================================================
// 3. BEVEL & WORM GEAR ENGINEERING SOLVER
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
    const m = clamp(Number(rawParams.bevelModule ?? 5), 2, 12);
    const b_raw = clamp(Number(rawParams.bevelFaceWidth ?? 38), 15, 80);

    const z2 = Math.max(z1 + 2, Math.round(z1 * ratio));
    const actualRatio = z2 / z1;
    const N2 = N1 / actualRatio;

    const delta1 = Math.atan(z1 / z2);
    const delta2 = Math.PI / 2 - delta1;
    const d1 = m * z1;
    const d2 = m * z2;
    const A0 = (m / 2) * Math.sqrt(z1 * z1 + z2 * z2); // Cone distance
    const b = Math.min(b_raw, A0 * 0.32); // Standard face width <= A0/3
    const bevelFactor = 1 - b / A0;
    const dm1 = d1 * (1 - b / (2 * A0));

    const v = (Math.PI * dm1 * N1) / 60000;
    const Ft = (1000 * P) / Math.max(v, 0.05);
    const alpha = 20 * DEG2RAD;
    const Fr = Ft * Math.tan(alpha) * Math.cos(delta1);
    const Fa = Ft * Math.tan(alpha) * Math.sin(delta1);

    const zv1 = z1 / Math.cos(delta1);
    const zv2 = z2 / Math.cos(delta2);
    const yv1 = Math.max(0.05, 0.154 - 0.912 / zv1);
    const sigmaB = 220; // Alloy steel reference MPa
    const bhn = 300;
    const Fb = sigmaB * b * m * Math.PI * yv1 * bevelFactor;
    const Q = (2 * zv2) / (zv1 + zv2);
    const K = 0.16 * Math.pow(bhn / 100, 2);
    const Fw = (0.75 * d1 * b * Q * K) / Math.cos(delta1);

    const Kv = 6 / (6 + v);
    const Feff = (1.25 * 1.3 * Ft) / Kv;
    const minFS = Math.min(Fb / Feff, Fw / Feff);

    let status: OperatingStatus = 'nominal';
    let statusMessage = '● Nominal: Straight bevel gear cone geometry and tooth strength satisfy 90° drive load.';
    if (minFS < 1.0) {
      status = 'critical';
      statusMessage = '✖ Critical: Bevel tooth bending or wear limit exceeded (FS < 1.0).';
    } else if (minFS < 1.4) {
      status = 'marginal';
      statusMessage = '▲ Marginal: Bevel safety factor tight; consider increasing outer module.';
    }

    const sweepData = [1.5, 2, 2.5, 3, 3.5, 4, 4.5].map((r) => {
      const z2s = Math.round(z1 * r);
      const d1r = Math.atan(z1 / z2s);
      const ftS = Ft;
      return {
        ratioOrStarts: r,
        axialThrustN: round(ftS * Math.tan(alpha) * Math.sin(d1r), 0),
        radialForceN: round(ftS * Math.tan(alpha) * Math.cos(d1r), 0),
        pitchAngleDeg: round(d1r * RAD2DEG, 1),
      };
    });

    return {
      status,
      statusMessage,
      metrics: [
        { key: 'delta1', label: 'Pinion Pitch Angle', symbol: 'δ₁', value: (delta1 * RAD2DEG).toFixed(1), numericValue: round(delta1 * RAD2DEG, 1), unit: 'deg' },
        { key: 'A0', label: 'Cone Distance', symbol: 'A₀', value: A0.toFixed(1), numericValue: round(A0, 1), unit: 'mm' },
        { key: 'Ft', label: 'Mean Tangential Load', symbol: 'Ft', value: Ft.toFixed(0), numericValue: round(Ft, 0), unit: 'N' },
        { key: 'Fa', label: 'Pinion Axial Thrust', symbol: 'Fa₁', value: Fa.toFixed(0), numericValue: round(Fa, 0), unit: 'N' },
        { key: 'Fb', label: 'Bevel Beam Strength', symbol: 'Fb', value: (Fb / 1000).toFixed(2), numericValue: round(Fb / 1000, 2), unit: 'kN' },
        { key: 'Fw', label: 'Bevel Wear Strength', symbol: 'Fw', value: (Fw / 1000).toFixed(2), numericValue: round(Fw / 1000, 2), unit: 'kN' },
        { key: 'FS', label: 'Min Safety Factor', symbol: 'FS', value: minFS.toFixed(2), numericValue: round(minFS, 2), unit: '—', status: minFS < 1 ? 'critical' : minFS < 1.4 ? 'marginal' : 'nominal' },
        { key: 'N2', label: 'Gear Output Speed', symbol: 'N₂', value: N2.toFixed(1), numericValue: round(N2, 1), unit: 'rpm' },
      ],
      equations: [
        {
          title: 'Pitch Cone Angles & Cone Distance',
          formula: 'δ₁ = arctan(z₁ / z₂),   A₀ = (m / 2) · √(z₁² + z₂²)',
          substitution: `δ₁ = arctan(${z1}/${z2}),  A₀ = (${m}/2)·√(${z1}² + ${z2}²)`,
          result: `δ₁ = ${(delta1 * RAD2DEG).toFixed(1)}°, A₀ = ${A0.toFixed(1)} mm`,
          unit: 'mm',
        },
        {
          title: 'Tredgold Formative Teeth & Beam Strength',
          formula: 'Fb = σ_b · b · m · π · y_v1 · (1 − b / A₀)',
          substitution: `Fb = ${sigmaB} × ${b.toFixed(1)} × ${m} × ${(Math.PI * yv1).toFixed(3)} × ${bevelFactor.toFixed(3)}`,
          result: `${(Fb / 1000).toFixed(2)} kN (FS = ${minFS.toFixed(2)})`,
          unit: 'kN',
        },
        {
          title: 'Bevel Force Components',
          formula: 'Fr = Ft·tan(α)·cos(δ₁),   Fa = Ft·tan(α)·sin(δ₁)',
          substitution: `Ft = ${Ft.toFixed(0)} N, α = 20°, δ₁ = ${(delta1 * RAD2DEG).toFixed(1)}°`,
          result: `Fr = ${Fr.toFixed(0)} N, Fa = ${Fa.toFixed(0)} N`,
          unit: 'N',
        },
      ],
      derivedRow: {
        driveMode: 'Straight Bevel (90°)',
        powerKw: round(P, 2),
        inputRpm: round(N1, 0),
        z1OrStarts: z1,
        z2: z2,
        moduleMm: round(m, 1),
        pitchOrLeadDeg: round(delta1 * RAD2DEG, 1),
        centerOrConeMm: round(A0, 1),
        outputRpm: round(N2, 1),
        efficiencyPct: 97.5,
        heatLossW: round(1000 * P * 0.025, 0),
        statusFlag: minFS >= 1.4 ? 'Safe' : minFS >= 1.0 ? 'Marginal' : 'Overstressed',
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
        title: 'Axial & Radial Bearing Thrust vs. Gear Ratio',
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

  // WORM & WORM WHEEL SOLVER
  const z1 = Math.round(clamp(Number(rawParams.wormStarts ?? 2), 1, 6));
  const z2 = Math.round(clamp(Number(rawParams.wormWheelTeeth ?? 40), 20, 80));
  const mx = clamp(Number(rawParams.wormModule ?? 5), 2, 12);
  const q = clamp(Number(rawParams.diameterFactor ?? 10), 7, 18);
  const mu = clamp(Number(rawParams.wormMu ?? 0.045), 0.015, 0.12);

  const ratio = z2 / z1;
  const N2 = N1 / ratio;
  const d1 = q * mx;
  const d2 = z2 * mx;
  const centerDist = (mx * (q + z2)) / 2;

  const leadRad = Math.atan(z1 / q);
  const leadDeg = leadRad * RAD2DEG;
  const frictionRad = Math.atan(mu);
  const frictionDeg = frictionRad * RAD2DEG;

  const alphaN = 20 * DEG2RAD;
  const etaFrac = clamp(
    (Math.cos(alphaN) - mu * Math.tan(leadRad)) /
      (Math.cos(alphaN) + mu / Math.tan(leadRad)),
    0.25,
    0.96,
  );
  const efficiencyPct = etaFrac * 100;
  const selfLocking = leadDeg <= frictionDeg;

  const rubbingVelocity = (Math.PI * d1 * N1) / (60000 * Math.cos(leadRad));
  const heatLossW = 1000 * P * (1 - etaFrac);
  const T1 = (60000 * P) / (2 * Math.PI * N1);
  const T2 = T1 * ratio * etaFrac;

  let status: OperatingStatus = 'nominal';
  let statusMessage = selfLocking
    ? '● Nominal (Self-Locking): Lead angle λ ≤ friction angle φ prevents back-driving.'
    : '● Nominal (Overhauling): Multi-start lead angle λ > φ provides high efficiency without self-locking.';
  if (efficiencyPct < 55 || heatLossW > 3500 || rubbingVelocity > 15) {
    status = 'critical';
    statusMessage = '✖ Critical: High thermal dissipation or excessive rubbing velocity; forced oil cooling required.';
  } else if (efficiencyPct < 70 || heatLossW > 2000) {
    status = 'marginal';
    statusMessage = '▲ Marginal: Moderate sliding heat loss; monitor sump temperature and bronze wear.';
  }

  const sweepData = [1, 2, 3, 4, 5, 6].map((starts) => {
    const lRad = Math.atan(starts / q);
    const eFrac = clamp(
      (Math.cos(alphaN) - mu * Math.tan(lRad)) /
        (Math.cos(alphaN) + mu / Math.tan(lRad)),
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
      { key: 'ratio', label: 'Transmission Ratio', symbol: 'i', value: `${ratio.toFixed(1)}:1`, numericValue: round(ratio, 1), unit: '—' },
      { key: 'lambda', label: 'Lead Angle', symbol: 'λ', value: leadDeg.toFixed(2), numericValue: round(leadDeg, 2), unit: 'deg' },
      { key: 'eta', label: 'Mesh Efficiency', symbol: 'η', value: efficiencyPct.toFixed(1), numericValue: round(efficiencyPct, 1), unit: '%', status: efficiencyPct < 55 ? 'critical' : efficiencyPct < 70 ? 'marginal' : 'nominal' },
      { key: 'a', label: 'Center Distance', symbol: 'a', value: centerDist.toFixed(1), numericValue: round(centerDist, 1), unit: 'mm' },
      { key: 'vs', label: 'Rubbing Velocity', symbol: 'vs', value: rubbingVelocity.toFixed(2), numericValue: round(rubbingVelocity, 2), unit: 'm/s' },
      { key: 'heat', label: 'Heat Dissipation', symbol: 'Q_loss', value: heatLossW.toFixed(0), numericValue: round(heatLossW, 0), unit: 'W', status: heatLossW > 3500 ? 'critical' : heatLossW > 2000 ? 'marginal' : 'nominal' },
      { key: 'T2', label: 'Output Wheel Torque', symbol: 'T₂', value: T2.toFixed(1), numericValue: round(T2, 1), unit: 'N·m' },
      { key: 'lock', label: 'Self-Locking', symbol: 'λ ≤ φ', value: selfLocking ? 'Yes' : 'No', numericValue: selfLocking ? 1 : 0, unit: `φ=${frictionDeg.toFixed(1)}°` },
    ],
    equations: [
      {
        title: 'Worm Lead Angle & Center Distance',
        formula: 'λ = arctan(z₁ / q),   a = m_x · (q + z₂) / 2',
        substitution: `λ = arctan(${z1} / ${q}),  a = ${mx} × (${q} + ${z2}) / 2`,
        result: `λ = ${leadDeg.toFixed(2)}°, a = ${centerDist.toFixed(1)} mm`,
        unit: 'deg / mm',
      },
      {
        title: 'Worm Gear Mesh Efficiency',
        formula: 'η = (cos α_n − μ·tan λ) / (cos α_n + μ·cot λ)',
        substitution: `η = (cos 20° − ${mu.toFixed(3)}·tan ${leadDeg.toFixed(1)}°) / (cos 20° + ${mu.toFixed(3)}·cot ${leadDeg.toFixed(1)}°) × 100`,
        result: `${efficiencyPct.toFixed(1)}% (Self-locking: ${selfLocking ? 'Active' : 'Overhauling'})`,
        unit: '%',
      },
      {
        title: 'Thermal Power Loss & Output Torque',
        formula: 'Q_loss = 1000·P·(1 − η),   T₂ = T₁ · i · η',
        substitution: `Q_loss = 1000 × ${P.toFixed(1)} × (1 − ${etaFrac.toFixed(3)})`,
        result: `Q_loss = ${heatLossW.toFixed(0)} W, T₂ = ${T2.toFixed(1)} N·m`,
        unit: 'W',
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
      title: 'Worm Mesh Efficiency & Thermal Loss vs. Number of Starts (z₁)',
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
// 4. MULTI-SPEED GEAR BOX ENGINEERING SOLVER
// ============================================================================
const STANDARD_PHI = [1.06, 1.12, 1.26, 1.41, 1.58, 1.78, 2.0];

export function solveGearBox(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const speedsCount = Number(rawParams.speedsCount ?? 6) as 4 | 6 | 9 | 12;
  const nMin = clamp(Number(rawParams.nMin ?? 100), 30, 500);
  const nMax = clamp(Number(rawParams.nMax ?? 1000), nMin + 150, 3200);
  const P = clamp(Number(rawParams.powerKw ?? 5.5), 1, 30);
  const nMotor = clamp(Number(rawParams.motorRpm ?? 1440), 720, 2880);
  const moduleMm = clamp(Number(rawParams.moduleMm ?? 3.0), 1.5, 6.0);
  const activeStep = Math.round(clamp(Number(rawParams.activeStep ?? 3), 1, speedsCount));

  const phiExact = Math.pow(nMax / nMin, 1 / (speedsCount - 1));
  // Closest R20/R40 preferred step ratio
  const phiPreferred = STANDARD_PHI.reduce((prev, curr) =>
    Math.abs(curr - phiExact) < Math.abs(prev - phiExact) ? curr : prev,
  );

  const speeds: number[] = [];
  const torques: number[] = [];
  for (let k = 0; k < speedsCount; k++) {
    const nk = nMin * Math.pow(phiExact, k);
    speeds.push(round(nk, 1));
    torques.push(round((60000 * P) / (2 * Math.PI * nk), 1));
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

  const activeSpeed = speeds[activeStep - 1] ?? speeds[0];
  const activeTorque = torques[activeStep - 1] ?? torques[0];
  const overallRatio = nMotor / activeSpeed;

  // Compute representative 2-stage gear tooth sum for constant center distance check
  const zMin = 18;
  const stage1MaxRatio = Math.pow(phiExact, speedsCount === 6 ? 2 : 1);
  const zSum = Math.round(zMin * (1 + stage1MaxRatio));
  const stageCenterDist = (moduleMm * zSum) / 2;

  const maxStepRatioExceeded =
    overallRatio > 16 || phiExact > 2.25 || stage1MaxRatio > 4.2;

  let status: OperatingStatus = 'nominal';
  let statusMessage = `● Nominal: ${speedsCount}-speed geometric progression (φ = ${phiExact.toFixed(3)}, nearest preferred ${phiPreferred}) within standard stage ratio limits.`;
  if (maxStepRatioExceeded) {
    status = 'critical';
    statusMessage = '✖ Critical: Stage transmission ratio exceeds 4:1 limit; increase number of speeds Z or reduce speed range.';
  } else if (Math.abs(phiExact - phiPreferred) > 0.1) {
    status = 'marginal';
    statusMessage = `▲ Marginal: Calculated φ = ${phiExact.toFixed(3)} deviates from standard preferred ratio (${phiPreferred}); adjust N_min or N_max.`;
  }

  const sweepData = speeds.map((sp, idx) => ({
    step: idx + 1,
    spindleSpeedRpm: sp,
    outputTorqueNm: torques[idx],
  }));

  return {
    status,
    statusMessage,
    metrics: [
      { key: 'phi', label: 'Progression Ratio', symbol: 'φ', value: phiExact.toFixed(3), numericValue: round(phiExact, 3), unit: `pref ${phiPreferred}` },
      { key: 'range', label: 'Speed Range Ratio', symbol: 'R_n', value: rangeRatio.toFixed(2), numericValue: round(rangeRatio, 2), unit: '—' },
      { key: 'struct', label: 'Structural Formula', symbol: 'Z', value: structuralFormula, numericValue: speedsCount, unit: `${speedsCount} steps` },
      { key: 'activeN', label: `Step ${activeStep} Speed`, symbol: `N_${activeStep}`, value: activeSpeed.toFixed(1), numericValue: activeSpeed, unit: 'rpm' },
      { key: 'activeT', label: `Step ${activeStep} Torque`, symbol: `T_${activeStep}`, value: activeTorque.toFixed(1), numericValue: activeTorque, unit: 'N·m' },
      { key: 'ratio', label: 'Overall Reduction', symbol: 'i_tot', value: overallRatio.toFixed(2), numericValue: round(overallRatio, 2), unit: ':1' },
      { key: 'center', label: 'Stage Center Dist.', symbol: 'a', value: stageCenterDist.toFixed(1), numericValue: round(stageCenterDist, 1), unit: 'mm' },
      { key: 'zSum', label: 'Teeth Sum (Stage 1)', symbol: 'Σz', value: String(zSum), numericValue: zSum, unit: 'teeth' },
    ],
    equations: [
      {
        title: 'Geometric Progression Ratio (φ)',
        formula: 'φ = (N_max / N_min)^(1 / (Z − 1))',
        substitution: `φ = (${nMax} / ${nMin})^(1 / (${speedsCount} − 1))`,
        result: `${phiExact.toFixed(3)} (Nearest R20/R40 standard: ${phiPreferred})`,
        unit: '—',
      },
      {
        title: 'Spindle Speed at Active Step k',
        formula: 'N_k = N_min · φ^(k − 1)',
        substitution: `N_${activeStep} = ${nMin} × (${phiExact.toFixed(3)})^(${activeStep} − 1)`,
        result: activeSpeed.toFixed(1),
        unit: 'rpm',
      },
      {
        title: 'Constant-Center Shaft Distance & Output Torque',
        formula: 'a = m · (z₁ + z₂) / 2,   T_k = 60,000 · P / (2π · N_k)',
        substitution: `a = ${moduleMm.toFixed(1)} × ${zSum} / 2,  T_${activeStep} = 9549.3 × ${P.toFixed(1)} / ${activeSpeed.toFixed(1)}`,
        result: `a = ${stageCenterDist.toFixed(1)} mm, T_${activeStep} = ${activeTorque.toFixed(1)} N·m`,
        unit: 'N·m',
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
      extra: {
        speedsCount,
        activeStep,
        speeds,
        torques,
        phiExact,
      },
    },
    parametricSeries: {
      title: 'Spindle Speed & Output Torque Across Gearbox Steps',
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
// 5. FRICTION CLUTCH ENGINEERING SOLVER
// ============================================================================
export function solveFrictionClutch(
  rawParams: Record<string, number | string | boolean>,
): SimulationOutput {
  const clutchType = String(rawParams.clutchType ?? 'single');
  const theory = String(rawParams.theory ?? 'uniform-wear');
  const nPairs =
    clutchType === 'single'
      ? 2
      : Math.round(clamp(Number(rawParams.frictionPairs ?? 6), 4, 12));
  const P = clamp(Number(rawParams.powerKw ?? 25), 2, 180);
  const N = clamp(Number(rawParams.shaftRpm ?? 1800), 400, 5000);
  const Ro = clamp(Number(rawParams.outerRadius ?? 130), 65, 220);
  const Ri = clamp(Number(rawParams.innerRadius ?? 75), 30, Ro - 12);
  const mu = clamp(Number(rawParams.mu ?? 0.32), 0.12, 0.55);
  const W = clamp(Number(rawParams.clampingForce ?? 4500), 500, 18000);
  const engagementPct = clamp(Number(rawParams.engagementPct ?? 100), 0, 100);

  const alphaEngage = engagementPct / 100;
  const Weff = W * alphaEngage;

  const Rm =
    theory === 'uniform-wear'
      ? (Ro + Ri) / 2
      : (2 * (Math.pow(Ro, 3) - Math.pow(Ri, 3))) /
        (3 * (Math.pow(Ro, 2) - Math.pow(Ri, 2)));

  const area = Math.PI * (Ro * Ro - Ri * Ri);
  const pMean = W / area; // N/mm^2 = MPa
  const pMax =
    theory === 'uniform-wear'
      ? W / (2 * Math.PI * Ri * (Ro - Ri))
      : pMean;

  const Treq = (60000 * P) / (2 * Math.PI * N); // N·m
  const TcapMax = (nPairs * mu * W * Rm) / 1000; // N·m at 100% clamp
  const TcapCurrent = (nPairs * mu * Weff * Rm) / 1000;
  const Pcap = (2 * Math.PI * N * TcapCurrent) / 60000;

  const reserveFactor = TcapCurrent / Math.max(Treq, 0.1);
  const radiusRatio = Ri / Ro;

  // Output shaft speed tracks input based on engagement & torque reserve
  const lockFrac = TcapCurrent >= Treq ? 1.0 : TcapCurrent / Math.max(Treq, 0.1);
  const outputRpm = N * lockFrac * (alphaEngage > 0.05 ? 1 : 0);
  const slipRpm = N - outputRpm;
  const slipHeatKw = (TcapCurrent * (2 * Math.PI * slipRpm)) / 60000;

  let status: OperatingStatus = 'nominal';
  let statusMessage =
    alphaEngage < 0.99
      ? `▲ Slipping / Partial Engagement (${engagementPct.toFixed(0)}%): Transmitting ${TcapCurrent.toFixed(1)} N·m (${slipHeatKw.toFixed(2)} kW frictional heat).`
      : '● Nominal: Engaged clutch torque capacity provides adequate reserve against slip (k_s ≥ 1.25) and safe lining pressure.';

  if (alphaEngage >= 0.99 && reserveFactor < 1.0) {
    status = 'critical';
    statusMessage = '✖ Critical: Clutch slips under full load (T_cap < T_req). Increase clamping force, friction pairs, or outer radius.';
  } else if (pMax > 0.35) {
    status = 'critical';
    statusMessage = `✖ Critical: Peak lining pressure (${pMax.toFixed(3)} MPa) exceeds 0.35 MPa woven/molded limit.`;
  } else if (alphaEngage >= 0.99 && (reserveFactor < 1.25 || pMax > 0.25)) {
    status = 'marginal';
    statusMessage = '▲ Marginal: Torque reserve factor below 1.25 or lining pressure elevated.';
  }

  const sweepData: Array<Record<string, number>> = [];
  for (let rRatio = 0.35; rRatio <= 0.85; rRatio += 0.05) {
    const riS = Ro * rRatio;
    const rmWear = (Ro + riS) / 2;
    const rmPress =
      (2 * (Math.pow(Ro, 3) - Math.pow(riS, 3))) /
      (3 * (Math.pow(Ro, 2) - Math.pow(riS, 2)));
    const pMaxConst = 0.22; // Fixed max allowable lining pressure (MPa)
    const wWear = 2 * Math.PI * pMaxConst * riS * (Ro - riS);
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
      { key: 'Rm', label: 'Mean Friction Radius', symbol: 'R_m', value: Rm.toFixed(1), numericValue: round(Rm, 1), unit: 'mm' },
      { key: 'Treq', label: 'Required Torque', symbol: 'T_req', value: Treq.toFixed(1), numericValue: round(Treq, 1), unit: 'N·m' },
      { key: 'Tcap', label: 'Clutch Torque Cap.', symbol: 'T_cap', value: TcapCurrent.toFixed(1), numericValue: round(TcapCurrent, 1), unit: 'N·m', status: reserveFactor < 1 ? 'critical' : 'nominal' },
      { key: 'Pcap', label: 'Transmissible Power', symbol: 'P_cap', value: Pcap.toFixed(1), numericValue: round(Pcap, 1), unit: 'kW' },
      { key: 'pMax', label: 'Max Lining Pressure', symbol: 'p_max', value: pMax.toFixed(3), numericValue: round(pMax, 3), unit: 'MPa', status: pMax > 0.35 ? 'critical' : pMax > 0.25 ? 'marginal' : 'nominal' },
      { key: 'ks', label: 'Torque Reserve', symbol: 'k_s', value: reserveFactor.toFixed(2), numericValue: round(reserveFactor, 2), unit: '—', status: reserveFactor < 1 ? 'critical' : reserveFactor < 1.25 ? 'marginal' : 'nominal' },
      { key: 'Nout', label: 'Output Shaft Speed', symbol: 'N_out', value: outputRpm.toFixed(0), numericValue: round(outputRpm, 0), unit: 'rpm' },
      { key: 'heat', label: 'Slip Heat Rate', symbol: 'Q_slip', value: slipHeatKw.toFixed(2), numericValue: round(slipHeatKw, 2), unit: 'kW' },
    ],
    equations: [
      {
        title:
          theory === 'uniform-wear'
            ? 'Mean Friction Radius (Uniform Wear Theory)'
            : 'Mean Friction Radius (Uniform Pressure Theory)',
        formula:
          theory === 'uniform-wear'
            ? 'R_m = (R_o + R_i) / 2'
            : 'R_m = (2/3) · (R_o³ − R_i³) / (R_o² − R_i²)',
        substitution:
          theory === 'uniform-wear'
            ? `R_m = (${Ro} + ${Ri}) / 2`
            : `R_m = (2/3) · (${Ro}³ − ${Ri}³) / (${Ro}² − ${Ri}²)`,
        result: Rm.toFixed(2),
        unit: 'mm',
      },
      {
        title: 'Frictional Torque Capacity',
        formula: 'T_cap = n · μ · W_eff · R_m / 1000',
        substitution: `T_cap = ${nPairs} × ${mu.toFixed(2)} × ${Weff.toFixed(0)} × ${Rm.toFixed(2)} / 1000`,
        result: `${TcapCurrent.toFixed(1)} N·m (Max @100%: ${TcapMax.toFixed(1)} N·m)`,
        unit: 'N·m',
      },
      {
        title: 'Contact Pressure & Reserve Factor',
        formula:
          theory === 'uniform-wear'
            ? 'p_max = W / (2π · R_i · (R_o − R_i)),   k_s = T_cap / T_req'
            : 'p = W / (π · (R_o² − R_i²)),   k_s = T_cap / T_req',
        substitution: `p_max = ${pMax.toFixed(3)} MPa,  k_s = ${TcapCurrent.toFixed(1)} / ${Treq.toFixed(1)}`,
        result: `p_max = ${pMax.toFixed(3)} MPa, k_s = ${reserveFactor.toFixed(2)}`,
        unit: 'MPa',
      },
    ],
    derivedRow: {
      clutchType: clutchType === 'single' ? 'Single-Plate (n=2)' : `Multi-Plate (n=${nPairs})`,
      theory: theory === 'uniform-wear' ? 'Uniform Wear' : 'Uniform Pressure',
      powerKw: round(P, 2),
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
      loadStressRatio: pMax / 0.35,
      extra: {
        clutchType,
        nPairs,
        Ro,
        Ri,
        engagementPct,
        TcapCurrent,
        Treq,
      },
    },
    parametricSeries: {
      title: 'Torque Capacity vs. Inner-to-Outer Radius Ratio (R_i / R_o)',
      xLabel: 'Radius Ratio (R_i / R_o)',
      xUnit: '—',
      y1Label: 'Wear-Limited Torque (p=0.22 MPa)',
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
    merged.driverRpm = Number(currentValues.driverRpm ?? merged.driverRpm);
    merged.d1 = Number(currentValues.d1 ?? merged.d1);
    const d2 = Number(currentValues.d2 ?? Number(merged.d1) * 2.5);
    merged.velocityRatio = clamp(d2 / Math.max(Number(merged.d1), 1), 1, 6);
    merged.centerDistance = Number(currentValues.centerDistance ?? merged.centerDistance);
    merged.mu = Number(currentValues.mu ?? merged.mu);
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
    merged.shaftRpm = Number(currentValues.shaftRpm ?? merged.shaftRpm);
    merged.outerRadius = Number(currentValues.outerRadiusMm ?? merged.outerRadius);
    merged.innerRadius = Number(currentValues.innerRadiusMm ?? merged.innerRadius);
    merged.mu = Number(currentValues.mu ?? merged.mu);
    merged.clampingForce = Number(currentValues.clampingForceN ?? merged.clampingForce);
    merged.engagementPct = Number(currentValues.engagementPct ?? merged.engagementPct);
  }

  return solveExperiment(id, merged).derivedRow;
}
