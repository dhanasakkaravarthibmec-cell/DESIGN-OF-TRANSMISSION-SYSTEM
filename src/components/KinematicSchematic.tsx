import React from 'react';
import { ExperimentId, SimulationOutput } from '../types/lab';

interface Props {
  experimentId: ExperimentId;
  params: Record<string, number | string | boolean>;
  output: SimulationOutput;
}

export const KinematicSchematic: React.FC<Props> = ({
  experimentId,
  params,
  output,
}) => {
  if (experimentId === 'gear-box') {
    const z = Number(params.speedsCount ?? 6);
    const activeStep = Number(params.activeStep ?? 1);
    const speeds = (output.kinematics.extra?.speeds as number[]) ?? [];
    const stages = z === 12 ? 4 : 3;
    const shaftX = stages === 4 ? [70, 210, 350, 490] : [80, 260, 460];
    const topY = 34;
    const botY = 210;
    const yForStep = (idx: number) =>
      botY - ((idx / Math.max(z - 1, 1)) * (botY - topY));

    const motorLevel = Math.floor(z * 0.65);

    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-4 mb-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Kinematic Ray Diagram ({z}-Speed Geometric Progression)
            </h4>
            <p className="text-xs text-slate-500">
              Structural formula {output.metrics[2]?.value} · Active Step {activeStep} highlighted ({output.derivedRow.activeSpeedRpm} rpm)
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-teal-700 font-medium">
            φ = {output.derivedRow.phiExact}
          </span>
        </div>
        <svg viewBox="0 0 580 245" className="w-full h-56 bg-slate-50 rounded-lg border border-slate-100">
          {/* Horizontal log-speed grid lines */}
          {Array.from({ length: z }).map((_, idx) => {
            const y = yForStep(idx);
            const isActive = idx + 1 === activeStep;
            return (
              <g key={idx}>
                <line
                  x1={55}
                  y1={y}
                  x2={shaftX[shaftX.length - 1] + 20}
                  y2={y}
                  stroke={isActive ? '#0d9488' : '#e2e8f0'}
                  strokeWidth={isActive ? 1.5 : 1}
                  strokeDasharray={isActive ? undefined : '3 3'}
                />
                <text
                  x={shaftX[shaftX.length - 1] + 26}
                  y={y + 3.5}
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fill={isActive ? '#0f766e' : '#64748b'}
                  fontWeight={isActive ? '600' : '400'}
                >
                  N{idx + 1}: {speeds[idx] ?? ''} rpm
                </text>
              </g>
            );
          })}

          {/* Vertical shaft lines */}
          {shaftX.map((x, sIdx) => (
            <g key={sIdx}>
              <line x1={x} y1={20} x2={x} y2={225} stroke="#0f2942" strokeWidth="2.5" />
              <text
                x={x}
                y={238}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill="#0f2942"
              >
                {sIdx === 0
                  ? 'Shaft I (In)'
                  : sIdx === shaftX.length - 1
                    ? 'Spindle'
                    : `Shaft ${sIdx + 1}`}
              </text>
            </g>
          ))}

          {/* Kinematic rays */}
          {Array.from({ length: z }).map((_, idx) => {
            const isAct = idx + 1 === activeStep;
            const yEnd = yForStep(idx);
            const yIn = yForStep(motorLevel);
            if (stages === 3) {
              const groupSize = z === 4 ? 2 : z === 6 ? 2 : 3;
              const interIdx = Math.floor(idx / groupSize) * groupSize + Math.floor(groupSize / 2);
              const yMid = yForStep(Math.min(interIdx, z - 1));
              return (
                <g key={idx}>
                  <polyline
                    points={`${shaftX[0]},${yIn} ${shaftX[1]},${yMid} ${shaftX[2]},${yEnd}`}
                    fill="none"
                    stroke={isAct ? '#0d9488' : '#94a3b8'}
                    strokeWidth={isAct ? 2.6 : 1.1}
                    opacity={isAct ? 1 : 0.6}
                  />
                  <circle cx={shaftX[1]} cy={yMid} r={isAct ? 4 : 2.5} fill={isAct ? '#0d9488' : '#64748b'} />
                  <circle cx={shaftX[2]} cy={yEnd} r={isAct ? 4.5 : 2.5} fill={isAct ? '#0f2942' : '#64748b'} />
                </g>
              );
            }
            const mid1 = Math.floor(idx / 4) * 4 + 1;
            const mid2 = Math.floor(idx / 2) * 2;
            return (
              <g key={idx}>
                <polyline
                  points={`${shaftX[0]},${yIn} ${shaftX[1]},${yForStep(mid1)} ${shaftX[2]},${yForStep(mid2)} ${shaftX[3]},${yEnd}`}
                  fill="none"
                  stroke={isAct ? '#0d9488' : '#94a3b8'}
                  strokeWidth={isAct ? 2.6 : 1.1}
                  opacity={isAct ? 1 : 0.55}
                />
                <circle cx={shaftX[3]} cy={yEnd} r={isAct ? 4.5 : 2.5} fill={isAct ? '#0f2942' : '#64748b'} />
              </g>
            );
          })}
          <circle cx={shaftX[0]} cy={yForStep(motorLevel)} r={5} fill="#0f2942" />
        </svg>
      </div>
    );
  }

  if (experimentId === 'belt-drives') {
    const theta1 = Number(output.derivedRow.wrapAngleDeg ?? 160);
    const t1 = Number(output.derivedRow.tightT1 ?? 500);
    const t2 = Number(output.derivedRow.slackT2 ?? 180);
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-4 mb-2">
          <h4 className="text-sm font-semibold text-slate-900">
            Open Belt Geometry & Strand Tension Schematic
          </h4>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            θ₁ = {theta1.toFixed(1)}° · L = {output.derivedRow.beltLength} mm
          </span>
        </div>
        <svg viewBox="0 0 560 205" className="w-full h-48 bg-slate-50 rounded-lg border border-slate-100">
          {/* Centerline */}
          <line x1={80} y1={102} x2={460} y2={102} stroke="#cbd5e1" strokeDasharray="6 4" strokeWidth="1.2" />
          {/* Tight bottom strand */}
          <line x1={130} y1={137} x2={400} y2={166} stroke="#0f2942" strokeWidth="4" />
          {/* Slack top strand */}
          <line x1={130} y1={67} x2={400} y2={38} stroke="#0d9488" strokeWidth="3" strokeDasharray="6 3" />
          {/* Small driver pulley */}
          <circle cx={130} cy={102} r={35} fill="#e2e8f0" stroke="#0f2942" strokeWidth="2.5" />
          <circle cx={130} cy={102} r={7} fill="#0f2942" />
          {/* Large driven pulley */}
          <circle cx={400} cy={102} r={64} fill="#e2e8f0" stroke="#0f2942" strokeWidth="2.5" />
          <circle cx={400} cy={102} r={9} fill="#0f2942" />
          {/* Labels */}
          <text x={130} y={160} textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#0f2942">
            d₁={params.d1}mm (θ₁={theta1.toFixed(0)}°)
          </text>
          <text x={400} y={185} textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#0f2942">
            d₂={output.derivedRow.d2}mm
          </text>
          <text x={265} y={44} textAnchor="middle" fontSize="11" fontWeight="600" fill="#0f766e">
            Slack Side T₂ = {t2.toFixed(1)} N
          </text>
          <text x={265} y={175} textAnchor="middle" fontSize="11" fontWeight="600" fill="#0f2942">
            Tight Side T₁ = {t1.toFixed(1)} N
          </text>
          <text x={265} y={96} textAnchor="middle" fontSize="10" fontFamily="IBM Plex Mono, monospace" fill="#64748b">
            Center Distance C = {output.derivedRow.centerDistance} mm
          </text>
        </svg>
      </div>
    );
  }

  if (experimentId === 'spur-helical-gear') {
    const isHelical = params.gearType === 'helical';
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-4 mb-2">
          <h4 className="text-sm font-semibold text-slate-900">
            Pitch-Point Tooth Force Vector Diagram
          </h4>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {isHelical ? `Helix β = ${params.helixAngle}°` : 'Spur β = 0°'} · α_n = 20°
          </span>
        </div>
        <svg viewBox="0 0 560 200" className="w-full h-48 bg-slate-50 rounded-lg border border-slate-100">
          {/* Pinion & Gear Pitch Circles */}
          <circle cx={170} cy={100} r={46} fill="none" stroke="#0f2942" strokeWidth="2" strokeDasharray="5 3" />
          <circle cx={312} cy={100} r={96} fill="none" stroke="#0d9488" strokeWidth="2" strokeDasharray="5 3" />
          <circle cx={170} cy={100} r={5} fill="#0f2942" />
          <circle cx={312} cy={100} r={6} fill="#0d9488" />
          {/* Pitch point P */}
          <circle cx={216} cy={100} r={5} fill="#dc2626" />
          {/* Tangential vector Ft */}
          <line x1={216} y1={100} x2={216} y2={35} stroke="#0f2942" strokeWidth="2.5" />
          <polygon points="216,28 211,38 221,38" fill="#0f2942" />
          <text x={225} y={42} fontSize="11" fontWeight="600" fontFamily="IBM Plex Mono, monospace" fill="#0f2942">
            Ft = {output.metrics.find((m) => m.key === 'Ft')?.value ?? output.derivedRow.tangentialForceN} N
          </text>
          {/* Radial vector Fr */}
          <line x1={216} y1={100} x2={155} y2={100} stroke="#0d9488" strokeWidth="2.5" />
          <polygon points="148,100 158,95 158,105" fill="#0d9488" />
          <text x={115} y={88} fontSize="11" fontWeight="600" fontFamily="IBM Plex Mono, monospace" fill="#0f766e">
            Fr
          </text>
          {/* Center distance annotation */}
          <text x={240} y={176} textAnchor="middle" fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#475569">
            Center Distance a = {output.derivedRow.centerDistMm} mm · Axial Thrust Fa = {output.metrics.find((m) => m.key === 'Fa')?.value ?? 0} N
          </text>
        </svg>
      </div>
    );
  }

  if (experimentId === 'bevel-worm-gear') {
    const isBevel = params.driveMode === 'bevel';
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-4 mb-2">
          <h4 className="text-sm font-semibold text-slate-900">
            {isBevel ? '90° Bevel Pitch Cone Geometry' : 'Worm Thread Inclined-Plane Self-Locking Triangle'}
          </h4>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {isBevel ? `δ₁ = ${output.derivedRow.pitchOrLeadDeg}°` : `γ = ${output.derivedRow.pitchOrLeadDeg}° · η = ${output.derivedRow.efficiencyPct}%`}
          </span>
        </div>
        <svg viewBox="0 0 560 195" className="w-full h-44 bg-slate-50 rounded-lg border border-slate-100">
          {isBevel ? (
            <g>
              <line x1={120} y1={145} x2={410} y2={145} stroke="#94a3b8" strokeDasharray="4 4" />
              <line x1={310} y1={25} x2={310} y2={165} stroke="#94a3b8" strokeDasharray="4 4" />
              {/* Cone apex at (310, 145) */}
              <polygon points="310,145 180,105 180,145" fill="#cbd5e1" opacity="0.65" stroke="#0f2942" strokeWidth="2" />
              <polygon points="310,145 180,105 310,45" fill="#99f6e4" opacity="0.55" stroke="#0d9488" strokeWidth="2" />
              <text x={205} y={136} fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#0f2942">
                δ₁ = {output.derivedRow.pitchOrLeadDeg}°
              </text>
              <text x={245} y={76} fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#0f766e">
                R = {output.derivedRow.centerOrConeMm} mm
              </text>
            </g>
          ) : (
            <g>
              {/* Inclined plane representing worm lead angle */}
              <polygon points="110,155 430,155 430,72" fill="#e2e8f0" stroke="#0f2942" strokeWidth="2" />
              <text x={190} y={145} fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#0f2942">
                Lead Angle γ = {output.derivedRow.pitchOrLeadDeg}°
              </text>
              <text x={445} y={120} fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#0f766e">
                z₁ = {params.wormStarts}
              </text>
              <text x={270} y={40} textAnchor="middle" fontSize="12" fontWeight="600" fill="#0f2942">
                Condition: {output.derivedRow.statusFlag} · Heat Loss = {output.derivedRow.heatLossW} W
              </text>
            </g>
          )}
        </svg>
      </div>
    );
  }

  // Friction Clutch schematic: Uniform Pressure vs Uniform Wear profile
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-4 mb-2">
        <h4 className="text-sm font-semibold text-slate-900">
          Annular Lining Contact Pressure Profile ({params.theory === 'uniform-wear' ? 'Uniform Wear p·r = C' : 'Uniform Pressure p = C'})
        </h4>
        <span className="text-xs font-mono tabular-nums text-slate-600">
          R_i = {params.innerRadius} mm · R_o = {params.outerRadius} mm · R_m = {output.metrics.find((m) => m.key === 'Rm')?.value ?? output.metrics[0]?.value} mm
        </span>
      </div>
      <svg viewBox="0 0 560 195" className="w-full h-44 bg-slate-50 rounded-lg border border-slate-100">
        {/* Radial axis */}
        <line x1={80} y1={155} x2={490} y2={155} stroke="#334155" strokeWidth="1.5" />
        <line x1={80} y1={28} x2={80} y2={155} stroke="#334155" strokeWidth="1.5" />
        {/* Lining radial band */}
        <rect x={180} y={155} width={220} height={14} fill="#926239" opacity="0.75" />
        {params.theory === 'uniform-wear' ? (
          <path d="M 180 48 Q 260 88 400 105 L 400 155 L 180 155 Z" fill="#0d9488" opacity="0.22" stroke="#0d9488" strokeWidth="2.5" />
        ) : (
          <rect x={180} y={76} width={220} height={79} fill="#0f2942" opacity="0.18" stroke="#0f2942" strokeWidth="2.5" />
        )}
        <text x={180} y={184} textAnchor="middle" fontSize="10" fontFamily="IBM Plex Mono, monospace" fill="#0f2942">
          R_i ({params.innerRadius} mm)
        </text>
        <text x={400} y={184} textAnchor="middle" fontSize="10" fontFamily="IBM Plex Mono, monospace" fill="#0f2942">
          R_o ({params.outerRadius} mm)
        </text>
        <text x={290} y={40} textAnchor="middle" fontSize="11" fontWeight="600" fill="#0f2942">
          p_max = {output.metrics.find((m) => m.key === 'pMax')?.value ?? output.metrics[4]?.value} MPa · Design Margin = {output.metrics.find((m) => m.key === 'ks')?.value ?? output.metrics[5]?.value}
        </text>
      </svg>
    </div>
  );
};
