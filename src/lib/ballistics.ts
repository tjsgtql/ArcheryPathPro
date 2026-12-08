export type FletchingType = 'spin' | 'vane' | 'feather';
export type TargetFaceSize = 40 | 60 | 80 | 122;
export type BowType = 'ilf' | 'hunting' | 'trad';

export interface GapBallisticParams {
  /** Bow limb architecture (determines F-D fullness, efficiency & virtual limb mass) */
  bowType: BowType;
  /** Bow draw weight (lbs, evaluated at standard 28" draw length) */
  drawWeightLbs: number;
  /** Arrow point + insert weight in grains */
  pointWeightGrains: number;
  /** Bare arrow shaft weight in grains */
  shaftGrains: number;
  /** Nock + fletching + pin/bushing weight in grains */
  rearGrains: number;
  /** Arrow length from nock throat to tip in cm (e.g. 30" = 76.2 cm) */
  arrowLengthCm: number;
  /** Vertical distance from eye down to arrow nock at full draw in cm */
  eyeToNockCm: number;
  /** Arrow outer shaft diameter in mm */
  shaftDiameterMm: number;
  /** Fletching drag profile */
  fletching: FletchingType;
  /** Whether launch speed automatically updates from bow energy model */
  autoSpeedFromEnergy: boolean;
  /** Manual launch speed override in m/s (used when autoSpeedFromEnergy is false) */
  manualSpeedMs: number;
  /** Speed calibration multiplier from chronograph / acoustic measurement (1.0 = pure theory) */
  speedCalibrationFactor: number;
  /** Bow virtual limb mass in grains (auto-updated by bowType, fine-tunable in advanced) */
  virtualLimbMassGrains: number;
  /** Line-of-sight distance to target in meters */
  targetDistanceM: number;
  /** Terrain slope angle in degrees (+ uphill, - downhill) */
  slopeDeg: number;
  /** Standard World Archery target face diameter in cm */
  targetFaceCm: TargetFaceSize;
  /** Bullseye height above ground in cm (WA standard 130 cm) */
  targetCenterHeightCm: number;
  /** Air temperature in Celsius */
  temperatureC: number;
  /** Range altitude above sea level in meters */
  altitudeM: number;
}

export interface TrajectoryPoint {
  /** Flight time in seconds */
  t: number;
  /** Horizontal world coordinate (m) */
  x: number;
  /** Vertical world coordinate relative to eye origin (m) */
  y: number;
  /** Distance projected along eye-to-bullseye line of sight (m) */
  losDist: number;
  /** Perpendicular height relative to line of sight (m) */
  losHeight: number;
  /** Instantaneous speed (m/s) */
  speed: number;
  /** Gravity drop below initial shaft tangent line (m, positive downward) */
  dropFromBore: number;
}

export interface ArrowFocInfo {
  totalMassGrains: number;
  totalMassGrams: number;
  focPct: number;
  balanceFromNockCm: number;
  statusLabel: string;
  advice: string;
}

export interface GapBallisticSolution {
  /** Effective launch speed used for calculation (m/s) */
  effectiveSpeedMs: number;
  /** Effective launch speed in FPS */
  effectiveSpeedFps: number;
  /** Arrow total mass & FOC metrics */
  foc: ArrowFocInfo;
  /** Air density (kg/m³) */
  airDensity: number;
  /** Aerodynamic drag factor k (1/m) */
  dragFactorK: number;
  /** Angle between arrow shaft axis and eye-to-tip sight ray (degrees) */
  tipSightAngleDeg: number;
  /** Launch pitch angle required to hit bullseye at targetDistanceM (degrees) */
  launchPitchDeg: number;
  /**
   * Required vertical aim point of the arrow tip on the target plane (cm).
   * Negative = aim BELOW bullseye (normal gap before Point-On).
   * Positive = aim ABOVE bullseye (beyond Point-On).
   */
  aimYCm: number;
  /** Height of recommended aim point above ground (cm; can be negative if below ground) */
  aimHeightAboveGroundCm: number;
  /** Exact Point-On (归零) distance where Gap = 0m (meters, null if beyond 110m) */
  pointOnDistanceM: number | null;
  /** Distance at which downward gap reaches maximum (m) */
  maxGapDistanceM: number;
  /** Maximum downward gap magnitude (cm, positive value representing distance below bullseye) */
  maxGapBelowCm: number;
  /** Gap at standard 18m indoor/outdoor reference (cm, negative = below bullseye) */
  gapAt18mCm: number;
  /** Gap at standard 30m reference (cm, negative = below bullseye) */
  gapAt30mCm: number;
  /** Impact height on target plane if archer aims tip dead-center at bullseye (cm, + high / - low) */
  bullseyeAimImpactYCm: number;
  /** Trajectory hitting bullseye when aiming at recommended gap */
  hitBullseyeTrajectory: TrajectoryPoint[];
  /** Trajectory if archer places arrow tip dead-center on bullseye */
  pointOnSightTrajectory: TrajectoryPoint[];
  /** Flight telemetry for hitting bullseye */
  flightTimeS: number;
  terminalSpeedMs: number;
  kineticEnergyJ: number;
  momentumNs: number;
  maxApexAboveLosM: number;
  totalGravityDropCm: number;
}

export interface WeightComparisonSeries {
  pointWeightGrains: number;
  isCurrent: boolean;
  totalMassGrains: number;
  speedMs: number;
  speedFps: number;
  focPct: number;
  focStatus: string;
  gap18mCm: number;
  gap30mCm: number;
  maxGapBelowCm: number;
  maxGapDistM: number;
  pointOnDistanceM: number | null;
  /** Sampled gap curve points from 5m to 65m */
  curve: Array<{ distanceM: number; aimYCm: number }>;
}

export interface GapRangeCardRow {
  distanceM: number;
  flightTimeS: number;
  terminalSpeedMs: number;
  speedRetentionPct: number;
  aimYCm: number;
  aimHeightAboveGroundCm: number;
  bullseyeAimImpactYCm: number;
  note: string;
}

export interface AcousticSpeedResult {
  speedOfSoundMs: number;
  soundDelayBiasS: number;
  trueFlightTimeS: number;
  averageSpeedMs: number;
  initialSpeedMs: number;
  initialSpeedFps: number;
  isValid: boolean;
  warning?: string;
}

const GRAVITY = 9.80665;
const GRAINS_TO_KG = 0.00006479891;
const GRAINS_TO_GRAMS = 0.06479891;
const LBS_TO_NEWTONS = 4.4482216;
export const MPS_TO_FPS = 3.280839895;
export const FPS_TO_MPS = 1 / MPS_TO_FPS;
export const INCH_TO_CM = 2.54;

export const BOW_TYPE_SPECS: Record<
  BowType,
  { label: string; fdFactor: number; internalEfficiency: number; defaultLimbMassGr: number }
> = {
  ilf: {
    label: '现代光弓/竞技反曲',
    fdFactor: 0.59,
    internalEfficiency: 0.94,
    defaultLimbMassGr: 105,
  },
  hunting: {
    label: '美猎反曲',
    fdFactor: 0.56,
    internalEfficiency: 0.92,
    defaultLimbMassGr: 130,
  },
  trad: {
    label: '传统弓/长弓',
    fdFactor: 0.52,
    internalEfficiency: 0.90,
    defaultLimbMassGr: 160,
  },
};

/** Compute total arrow mass in grains */
export function getTotalArrowMassGrains(params: GapBallisticParams): number {
  return Math.max(100, params.pointWeightGrains + params.shaftGrains + params.rearGrains);
}

const STANDARD_DRAW_LENGTH_IN = 28.0;

/** Compute stored mechanical energy (Joules) of bow from draw weight & bow type at standard 28" draw */
export function computeBowStoredEnergyJ(params: GapBallisticParams): number {
  const spec = BOW_TYPE_SPECS[params.bowType];
  const braceHeightIn = 7.5;
  const powerStrokeM = (STANDARD_DRAW_LENGTH_IN - braceHeightIn) * 0.0254;
  const drawForceN = Math.max(10, params.drawWeightLbs) * LBS_TO_NEWTONS;
  return spec.fdFactor * drawForceN * powerStrokeM;
}

/**
 * Compute theoretical launch speed (m/s) directly from bow draw weight (at 28" standard draw),
 * bow architecture, virtual limb mass, and total arrow mass.
 */
export function computeTheoreticalBowSpeedMs(
  params: GapBallisticParams,
  totalMassGrainsOverride?: number
): number {
  const spec = BOW_TYPE_SPECS[params.bowType];
  const storedJ = computeBowStoredEnergyJ(params);
  const deliverableJ = storedJ * spec.internalEfficiency;
  const totalMassGr = totalMassGrainsOverride ?? getTotalArrowMassGrains(params);
  const effectiveMassKg = Math.max(0.008, (totalMassGr + params.virtualLimbMassGrains) * GRAINS_TO_KG);
  return Math.sqrt((2 * deliverableJ) / effectiveMassKg);
}

/** Effective launch speed for current parameter state (includes calibration multiplier if set) */
export function computeEffectiveSpeedMs(params: GapBallisticParams): number {
  if (!params.autoSpeedFromEnergy) {
    return params.manualSpeedMs;
  }
  return computeTheoreticalBowSpeedMs(params) * params.speedCalibrationFactor;
}

/** Compute Front-of-Center (FOC %) and balance guidance from component weights */
export function computeArrowFoc(params: GapBallisticParams): ArrowFocInfo {
  const totalMassGrains = getTotalArrowMassGrains(params);
  const totalMassGrams = totalMassGrains * GRAINS_TO_GRAMS;
  const L = Math.max(50, params.arrowLengthCm);

  // Component center-of-mass fractions measured from nock throat (0) toward tip (1)
  // Point + brass weighted insert merged near front end (~0.96 L; <0.6% FOC variance vs split)
  const xRear = 0.08 * L;
  const xShaft = 0.50 * L;
  const xPoint = 0.965 * L;

  const balanceFromNockCm =
    (params.rearGrains * xRear + params.shaftGrains * xShaft + params.pointWeightGrains * xPoint) /
    totalMassGrains;

  const focPct = ((balanceFromNockCm - 0.5 * L) / L) * 100;

  let statusLabel = '均衡靶射';
  let advice = '重心均衡，适合室内外常规靶射与稳定飞行。';
  if (focPct < 8) {
    statusLabel = '重心偏后';
    advice = 'FOC 偏低（<8%），飞行后段稳定性较弱，可适当加重箭头。';
  } else if (focPct < 10) {
    statusLabel = '轻头平稳';
    advice = '偏轻头配置（8%–10%），初速快但远距下坠减幅有限。';
  } else if (focPct <= 15) {
    statusLabel = '均衡靶射';
    advice = '经典靶射区间（10%–15%），兼顾姿态恢复与弹道平直度。';
  } else if (focPct <= 20) {
    statusLabel = '高 FOC 稳定';
    advice = '高前置重心（15%–20%），可明显抬高远距瞄点；增重较多时需留意箭杆动态挠度变软。';
  } else {
    statusLabel = '极高 FOC（重头）';
    advice = '超过 20% 极重头，显著缩短归零距离；建议配合更硬挠度（Spine 更小）箭杆以防偏箭。';
  }

  return {
    totalMassGrains,
    totalMassGrams,
    focPct,
    balanceFromNockCm,
    statusLabel,
    advice,
  };
}

/** Compute air density (kg/m^3) from altitude (m) and temperature (C) */
export function computeAirDensity(altitudeM: number, temperatureC: number): number {
  const clampedAlt = Math.max(-500, Math.min(6000, altitudeM));
  const pressurePa = 101325 * Math.pow(1 - 2.25577e-5 * clampedAlt, 5.25588);
  const tempK = Math.max(220, temperatureC + 273.15);
  return pressurePa / (287.058 * tempK);
}

/** Compute effective ballistic drag coefficient k (1/m) in calm air */
export function computeArrowDragK(
  totalMassGrains: number,
  shaftDiameterMm: number,
  fletching: FletchingType,
  altitudeM: number,
  temperatureC: number
): { airDensity: number; dragFactorK: number } {
  const airDensity = computeAirDensity(altitudeM, temperatureC);
  const massKg = Math.max(0.005, totalMassGrains * GRAINS_TO_KG);

  const shaftEffectiveArea = 1.85e-5 * Math.pow(shaftDiameterMm / 4.2, 1.15);
  let fletchEffectiveArea = 5.4e-5;
  if (fletching === 'vane') {
    fletchEffectiveArea = 7.8e-5;
  } else if (fletching === 'feather') {
    fletchEffectiveArea = 13.5e-5;
  }

  const dragFactorK = (airDensity * (shaftEffectiveArea + fletchEffectiveArea)) / (2 * massKg);
  return { airDensity, dragFactorK };
}

interface Sim2DResult {
  points: TrajectoryPoint[];
  impactYCm: number;
  flightTimeS: number;
  terminalSpeedMs: number;
  maxApexAboveLosM: number;
  totalGravityDropCm: number;
}

/**
 * 4th-order Runge-Kutta 2D vertical-plane aerodynamic integrator (calm air).
 * Arrow nock launches from eye-offset (h*sin(slope), -h*cos(slope)) at world pitch launchPitchRad.
 */
function simulateCalmFlight(
  v0: number,
  dragK: number,
  eyeToNockM: number,
  targetDistM: number,
  slopeRad: number,
  launchPitchRad: number,
  recordPoints: boolean
): Sim2DResult {
  const cosSlope = Math.cos(slopeRad);
  const sinSlope = Math.sin(slopeRad);

  let x = eyeToNockM * sinSlope;
  let y = -eyeToNockM * cosSlope;
  let vx = v0 * Math.cos(launchPitchRad);
  let vy = v0 * Math.sin(launchPitchRad);

  const initX = x;
  const initY = y;
  const initVx = vx;
  const initVy = vy;

  const dt = 0.004;
  let t = 0;
  const maxTime = 5.5;
  const sampleInterval = recordPoints ? Math.max(1, Math.floor(targetDistM / 35)) : 99999;

  const points: TrajectoryPoint[] = [];
  let maxApexAboveLosM = -eyeToNockM;

  const pushPoint = (ct: number, cx: number, cy: number, cvx: number, cvy: number) => {
    const losDist = cx * cosSlope + cy * sinSlope;
    const losHeight = -cx * sinSlope + cy * cosSlope;
    if (losHeight > maxApexAboveLosM) maxApexAboveLosM = losHeight;
    if (!recordPoints) return;

    const boreY = initY + (initVy / Math.max(0.1, initVx)) * (cx - initX);
    points.push({
      t: ct,
      x: cx,
      y: cy,
      losDist,
      losHeight,
      speed: Math.hypot(cvx, cvy),
      dropFromBore: Math.max(0, boreY - cy),
    });
  };

  pushPoint(0, x, y, vx, vy);

  const deriv = (cvx: number, cvy: number) => {
    const v = Math.hypot(cvx, cvy);
    return {
      ax: -dragK * v * cvx,
      ay: -GRAVITY - dragK * v * cvy,
    };
  };

  let prevLosDist = x * cosSlope + y * sinSlope;
  let stepCount = 0;

  while (t < maxTime) {
    const d1 = deriv(vx, vy);
    const vx2 = vx + 0.5 * dt * d1.ax;
    const vy2 = vy + 0.5 * dt * d1.ay;
    const d2 = deriv(vx2, vy2);

    const vx3 = vx + 0.5 * dt * d2.ax;
    const vy3 = vy + 0.5 * dt * d2.ay;
    const d3 = deriv(vx3, vy3);

    const vx4 = vx + dt * d3.ax;
    const vy4 = vy + dt * d3.ay;
    const d4 = deriv(vx4, vy4);

    const nx = x + (dt / 6) * (vx + 2 * vx2 + 2 * vx3 + vx4);
    const ny = y + (dt / 6) * (vy + 2 * vy2 + 2 * vy3 + vy4);
    const nvx = vx + (dt / 6) * (d1.ax + 2 * d2.ax + 2 * d3.ax + d4.ax);
    const nvy = vy + (dt / 6) * (d1.ay + 2 * d2.ay + 2 * d3.ay + d4.ay);
    const nt = t + dt;

    const nextLosDist = nx * cosSlope + ny * sinSlope;

    if (nextLosDist >= targetDistM) {
      const frac =
        nextLosDist > prevLosDist
          ? (targetDistM - prevLosDist) / (nextLosDist - prevLosDist)
          : 0;
      const fx = x + frac * (nx - x);
      const fy = y + frac * (ny - y);
      const fvx = vx + frac * (nvx - vx);
      const fvy = vy + frac * (nvy - vy);
      const ft = t + frac * dt;

      pushPoint(ft, fx, fy, fvx, fvy);

      const targetX = targetDistM * cosSlope;
      const targetY = targetDistM * sinSlope;
      const dx = fx - targetX;
      const dy = fy - targetY;
      const impactYCm = (-dx * sinSlope + dy * cosSlope) * 100;
      const boreY = initY + (initVy / Math.max(0.1, initVx)) * (fx - initX);

      return {
        points,
        impactYCm,
        flightTimeS: ft,
        terminalSpeedMs: Math.hypot(fvx, fvy),
        maxApexAboveLosM,
        totalGravityDropCm: Math.max(0, (boreY - fy) * 100),
      };
    }

    x = nx;
    y = ny;
    vx = nvx;
    vy = nvy;
    t = nt;
    prevLosDist = nextLosDist;
    stepCount++;

    const losHeight = -x * sinSlope + y * cosSlope;
    if (losHeight > maxApexAboveLosM) maxApexAboveLosM = losHeight;

    if (recordPoints && stepCount % sampleInterval === 0) {
      pushPoint(t, x, y, vx, vy);
    }
    if (vx <= 0.5 || y < -120) break;
  }

  const targetX = targetDistM * cosSlope;
  const targetY = targetDistM * sinSlope;
  const impactYCm = (-(x - targetX) * sinSlope + (y - targetY) * cosSlope) * 100;
  const boreY = initY + (initVy / Math.max(0.1, initVx)) * (x - initX);

  return {
    points,
    impactYCm,
    flightTimeS: t,
    terminalSpeedMs: Math.hypot(vx, vy),
    maxApexAboveLosM,
    totalGravityDropCm: Math.max(0, (boreY - y) * 100),
  };
}

/** Solve exact launch pitch angle (rad) to hit bullseye (impactY = 0) at targetDistM and slopeRad */
function solveHitPitchRad(
  v0: number,
  dragK: number,
  eyeToNockM: number,
  targetDistM: number,
  slopeRad: number
): number {
  let low = slopeRad - 0.08;
  let high = slopeRad + 0.78;
  for (let i = 0; i < 24; i++) {
    const mid = 0.5 * (low + high);
    const res = simulateCalmFlight(v0, dragK, eyeToNockM, targetDistM, slopeRad, mid, false);
    if (res.impactYCm < 0) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return 0.5 * (low + high);
}

/**
 * Given arrow launch pitch angle (rad) relative to world horizontal,
 * compute where the Eye -> Arrow Tip ray intersects the target plane (cm, negative = below bullseye).
 */
function computeTipAimYCm(
  launchPitchRad: number,
  slopeRad: number,
  eyeToNockM: number,
  arrowLengthM: number,
  targetDistM: number
): number {
  // Work in LOS-aligned frame where LOS is horizontal, eye is (0,0), nock is (0, -h)
  const relPitch = launchPitchRad - slopeRad;
  const tipX = arrowLengthM * Math.cos(relPitch);
  const tipY = -eyeToNockM + arrowLengthM * Math.sin(relPitch);
  const sightAngleRelLos = Math.atan2(tipY, Math.max(0.05, tipX));
  return targetDistM * Math.tan(sightAngleRelLos) * 100;
}

/**
 * Inverse geometry: Given desired arrow tip aim position aimYCm on the target plane,
 * compute the exact world launch pitch angle (rad) of the arrow shaft.
 */
function computeLaunchPitchForTipAimRad(
  aimYCm: number,
  slopeRad: number,
  eyeToNockM: number,
  arrowLengthM: number,
  targetDistM: number
): number {
  const sightAngleRelLos = Math.atan2(aimYCm / 100, targetDistM);
  const ratio = Math.max(-0.98, Math.min(0.98, (eyeToNockM * Math.cos(sightAngleRelLos)) / arrowLengthM));
  const relPitch = sightAngleRelLos + Math.asin(ratio);
  return slopeRad + relPitch;
}

/**
 * Solve exact Point-On (归零) distance where aiming arrow tip directly at bullseye hits bullseye.
 * Physically: launch at pitch = slope + asin(h / L) and find where trajectory descends back through LOS (losHeight = 0).
 */
export function solvePointOnDistanceM(
  v0: number,
  dragK: number,
  eyeToNockM: number,
  arrowLengthM: number,
  slopeRad: number
): number | null {
  const ratio = Math.min(0.95, Math.max(0.001, eyeToNockM / arrowLengthM));
  const poPitchRad = slopeRad + Math.asin(ratio);

  const cosSlope = Math.cos(slopeRad);
  const sinSlope = Math.sin(slopeRad);

  let x = eyeToNockM * sinSlope;
  let y = -eyeToNockM * cosSlope;
  let vx = v0 * Math.cos(poPitchRad);
  let vy = v0 * Math.sin(poPitchRad);

  const dt = 0.004;
  let t = 0;
  let prevLosH = -x * sinSlope + y * cosSlope;
  let prevLosD = x * cosSlope + y * sinSlope;
  let passedTip = false;

  const deriv = (cvx: number, cvy: number) => {
    const v = Math.hypot(cvx, cvy);
    return { ax: -dragK * v * cvx, ay: -GRAVITY - dragK * v * cvy };
  };

  while (t < 6.0) {
    const d1 = deriv(vx, vy);
    const vx2 = vx + 0.5 * dt * d1.ax;
    const vy2 = vy + 0.5 * dt * d1.ay;
    const d2 = deriv(vx2, vy2);
    const vx3 = vx + 0.5 * dt * d2.ax;
    const vy3 = vy + 0.5 * dt * d2.ay;
    const d3 = deriv(vx3, vy3);
    const vx4 = vx + dt * d3.ax;
    const vy4 = vy + dt * d3.ay;
    const d4 = deriv(vx4, vy4);

    x += (dt / 6) * (vx + 2 * vx2 + 2 * vx3 + vx4);
    y += (dt / 6) * (vy + 2 * vy2 + 2 * vy3 + vy4);
    vx += (dt / 6) * (d1.ax + 2 * d2.ax + 2 * d3.ax + d4.ax);
    vy += (dt / 6) * (d1.ay + 2 * d2.ay + 2 * d3.ay + d4.ay);
    t += dt;

    const losD = x * cosSlope + y * sinSlope;
    const losH = -x * sinSlope + y * cosSlope;

    if (losD > Math.max(2.0, arrowLengthM * 2) && losH > 0) {
      passedTip = true;
    }

    if (passedTip && prevLosH >= 0 && losH <= 0) {
      const frac = prevLosH / Math.max(1e-9, prevLosH - losH);
      const poDist = prevLosD + frac * (losD - prevLosD);
      return poDist <= 120 ? poDist : null;
    }

    if (losD > 125 || vx <= 0.5) break;
    prevLosH = losH;
    prevLosD = losD;
  }

  return null;
}

/** Helper to evaluate vertical gap aimYCm at any distance for given physical scalars */
function evaluateGapAtDistance(
  v0: number,
  dragK: number,
  eyeToNockM: number,
  arrowLengthM: number,
  distanceM: number,
  slopeRad: number
): number {
  const pitch = solveHitPitchRad(v0, dragK, eyeToNockM, distanceM, slopeRad);
  return computeTipAimYCm(pitch, slopeRad, eyeToNockM, arrowLengthM, distanceM);
}

/** Main Gap Shooting solver */
export function solveGapBallistics(params: GapBallisticParams): GapBallisticSolution {
  const foc = computeArrowFoc(params);
  const effectiveSpeedMs = computeEffectiveSpeedMs(params);
  const { airDensity, dragFactorK } = computeArrowDragK(
    foc.totalMassGrains,
    params.shaftDiameterMm,
    params.fletching,
    params.altitudeM,
    params.temperatureC
  );

  const eyeToNockM = params.eyeToNockCm / 100;
  const arrowLengthM = params.arrowLengthCm / 100;
  const slopeRad = (params.slopeDeg * Math.PI) / 180;

  // 1. Solve exact launch pitch to hit bullseye at current targetDistanceM
  const hitPitchRad = solveHitPitchRad(
    effectiveSpeedMs,
    dragFactorK,
    eyeToNockM,
    params.targetDistanceM,
    slopeRad
  );

  const hitSim = simulateCalmFlight(
    effectiveSpeedMs,
    dragFactorK,
    eyeToNockM,
    params.targetDistanceM,
    slopeRad,
    hitPitchRad,
    true
  );

  const aimYCm = computeTipAimYCm(
    hitPitchRad,
    slopeRad,
    eyeToNockM,
    arrowLengthM,
    params.targetDistanceM
  );

  // 2. Simulate what happens if archer places arrow tip dead-center on bullseye (aimYCm = 0)
  const poPitchRad = computeLaunchPitchForTipAimRad(
    0,
    slopeRad,
    eyeToNockM,
    arrowLengthM,
    params.targetDistanceM
  );
  const poSim = simulateCalmFlight(
    effectiveSpeedMs,
    dragFactorK,
    eyeToNockM,
    params.targetDistanceM,
    slopeRad,
    poPitchRad,
    true
  );

  // 3. Exact Point-On distance (归零距离)
  const pointOnDistanceM = solvePointOnDistanceM(
    effectiveSpeedMs,
    dragFactorK,
    eyeToNockM,
    arrowLengthM,
    slopeRad
  );

  // 4. Reference 18m / 30m gaps & max gap peak scan (5m..60m)
  const gapAt18mCm = evaluateGapAtDistance(
    effectiveSpeedMs,
    dragFactorK,
    eyeToNockM,
    arrowLengthM,
    18,
    slopeRad
  );
  const gapAt30mCm = evaluateGapAtDistance(
    effectiveSpeedMs,
    dragFactorK,
    eyeToNockM,
    arrowLengthM,
    30,
    slopeRad
  );

  let maxGapBelowCm = 0;
  let maxGapDistanceM = 18;
  const scanLimit = pointOnDistanceM ? Math.min(70, Math.ceil(pointOnDistanceM)) : 65;
  for (let d = 6; d <= scanLimit; d += 2) {
    const y = evaluateGapAtDistance(
      effectiveSpeedMs,
      dragFactorK,
      eyeToNockM,
      arrowLengthM,
      d,
      slopeRad
    );
    if (-y > maxGapBelowCm) {
      maxGapBelowCm = -y;
      maxGapDistanceM = d;
    }
  }

  const massKg = foc.totalMassGrains * GRAINS_TO_KG;
  const kineticEnergyJ = 0.5 * massKg * hitSim.terminalSpeedMs * hitSim.terminalSpeedMs;
  const momentumNs = massKg * hitSim.terminalSpeedMs;

  return {
    effectiveSpeedMs,
    effectiveSpeedFps: effectiveSpeedMs * MPS_TO_FPS,
    foc,
    airDensity,
    dragFactorK,
    tipSightAngleDeg: (Math.atan2(eyeToNockM, arrowLengthM) * 180) / Math.PI,
    launchPitchDeg: (hitPitchRad * 180) / Math.PI,
    aimYCm,
    aimHeightAboveGroundCm: params.targetCenterHeightCm + aimYCm,
    pointOnDistanceM,
    maxGapDistanceM,
    maxGapBelowCm,
    gapAt18mCm,
    gapAt30mCm,
    bullseyeAimImpactYCm: poSim.impactYCm,
    hitBullseyeTrajectory: hitSim.points,
    pointOnSightTrajectory: poSim.points,
    flightTimeS: hitSim.flightTimeS,
    terminalSpeedMs: hitSim.terminalSpeedMs,
    kineticEnergyJ,
    momentumNs,
    maxApexAboveLosM: hitSim.maxApexAboveLosM,
    totalGravityDropCm: hitSim.totalGravityDropCm,
  };
}

export interface FullPointOnTrajectoryResult {
  endDistanceM: number;
  isExactPointOn: boolean;
  launchPitchDeg: number;
  points: TrajectoryPoint[];
  flightTimeS: number;
  terminalSpeedMs: number;
  maxApexAboveLosM: number;
  totalGravityDropCm: number;
}

/** Simulate complete Point-On trajectory (aiming arrow tip at bullseye) from 0m to Point-On distance */
export function simulateFullPointOnTrajectory(
  params: GapBallisticParams,
  solution: GapBallisticSolution
): FullPointOnTrajectoryResult {
  const v0 = solution.effectiveSpeedMs;
  const dragK = solution.dragFactorK;
  const eyeToNockM = params.eyeToNockCm / 100;
  const arrowLengthM = params.arrowLengthCm / 100;
  const slopeRad = (params.slopeDeg * Math.PI) / 180;

  const isExactPointOn = solution.pointOnDistanceM !== null;
  const endDistanceM = solution.pointOnDistanceM ?? 100;
  const ratio = Math.min(0.95, Math.max(0.001, eyeToNockM / arrowLengthM));
  const poPitchRad = slopeRad + Math.asin(ratio);

  const sim = simulateCalmFlight(
    v0,
    dragK,
    eyeToNockM,
    endDistanceM,
    slopeRad,
    poPitchRad,
    true
  );

  return {
    endDistanceM,
    isExactPointOn,
    launchPitchDeg: (poPitchRad * 180) / Math.PI,
    points: sim.points,
    flightTimeS: sim.flightTimeS,
    terminalSpeedMs: sim.terminalSpeedMs,
    maxApexAboveLosM: sim.maxApexAboveLosM,
    totalGravityDropCm: sim.totalGravityDropCm,
  };
}

/** Simulate real-time impact height (cm) when user drags arrow tip to custom aimYCm on target stand */
export function simulateGapCustomAim(
  params: GapBallisticParams,
  aimYCm: number
): { impactYCm: number; flightTimeS: number } {
  const foc = computeArrowFoc(params);
  const v0 = computeEffectiveSpeedMs(params);
  const { dragFactorK } = computeArrowDragK(
    foc.totalMassGrains,
    params.shaftDiameterMm,
    params.fletching,
    params.altitudeM,
    params.temperatureC
  );
  const eyeToNockM = params.eyeToNockCm / 100;
  const arrowLengthM = params.arrowLengthCm / 100;
  const slopeRad = (params.slopeDeg * Math.PI) / 180;

  const pitchRad = computeLaunchPitchForTipAimRad(
    aimYCm,
    slopeRad,
    eyeToNockM,
    arrowLengthM,
    params.targetDistanceM
  );

  const sim = simulateCalmFlight(
    v0,
    dragFactorK,
    eyeToNockM,
    params.targetDistanceM,
    slopeRad,
    pitchRad,
    false
  );

  return { impactYCm: sim.impactYCm, flightTimeS: sim.flightTimeS };
}

/**
 * Reverse-calibrate exact eye-to-nock vertical height (cm) from an observed gap on the range.
 * observedGapBelowCm: positive number for below bullseye (e.g. 120 cm = 1.2m below bullseye).
 */
export function solveEyeToNockFromObservedGap(
  params: GapBallisticParams,
  observedDistanceM: number,
  observedGapBelowCm: number
): number {
  const foc = computeArrowFoc(params);
  const v0 = computeEffectiveSpeedMs(params);
  const { dragFactorK } = computeArrowDragK(
    foc.totalMassGrains,
    params.shaftDiameterMm,
    params.fletching,
    params.altitudeM,
    params.temperatureC
  );
  const arrowLengthM = params.arrowLengthCm / 100;
  const slopeRad = (params.slopeDeg * Math.PI) / 180;
  const targetAimYCm = -observedGapBelowCm;

  // Higher eyeToNockM => more negative aimYCm (larger downward gap)
  let lowH = 0.025;
  let highH = 0.24;
  for (let i = 0; i < 24; i++) {
    const midH = 0.5 * (lowH + highH);
    const y = evaluateGapAtDistance(v0, dragFactorK, midH, arrowLengthM, observedDistanceM, slopeRad);
    if (y > targetAimYCm) {
      // Gap too small => need larger eye-to-nock height
      lowH = midH;
    } else {
      highH = midH;
    }
  }
  return Number((((lowH + highH) * 0.5) * 100).toFixed(1));
}

/** Generate multi-weight Gap curves (5m–65m) and Point-On / 18m / 30m comparison metrics */
export function generateWeightComparison(
  params: GapBallisticParams,
  presetPointWeights: number[] = [100, 150, 200, 250]
): WeightComparisonSeries[] {
  const weightSet = new Set<number>(presetPointWeights);
  weightSet.add(params.pointWeightGrains);
  const sortedWeights = Array.from(weightSet).sort((a, b) => a - b);

  const eyeToNockM = params.eyeToNockCm / 100;
  const arrowLengthM = params.arrowLengthCm / 100;
  const slopeRad = (params.slopeDeg * Math.PI) / 180;

  const sampleDistances: number[] = [];
  for (let d = 5; d <= 65; d += 2.5) {
    sampleDistances.push(d);
  }

  return sortedWeights.map((pw) => {
    const variantParams: GapBallisticParams = {
      ...params,
      pointWeightGrains: pw,
      autoSpeedFromEnergy: true,
    };
    const foc = computeArrowFoc(variantParams);
    const speedMs =
      pw === params.pointWeightGrains
        ? computeEffectiveSpeedMs(params)
        : computeTheoreticalBowSpeedMs(params, foc.totalMassGrains) * params.speedCalibrationFactor;

    const { dragFactorK } = computeArrowDragK(
      foc.totalMassGrains,
      params.shaftDiameterMm,
      params.fletching,
      params.altitudeM,
      params.temperatureC
    );

    const curve = sampleDistances.map((d) => ({
      distanceM: d,
      aimYCm: evaluateGapAtDistance(speedMs, dragFactorK, eyeToNockM, arrowLengthM, d, slopeRad),
    }));

    const gap18mCm = evaluateGapAtDistance(speedMs, dragFactorK, eyeToNockM, arrowLengthM, 18, slopeRad);
    const gap30mCm = evaluateGapAtDistance(speedMs, dragFactorK, eyeToNockM, arrowLengthM, 30, slopeRad);
    const pointOnDistanceM = solvePointOnDistanceM(
      speedMs,
      dragFactorK,
      eyeToNockM,
      arrowLengthM,
      slopeRad
    );

    let maxGapBelowCm = 0;
    let maxGapDistM = 18;
    for (const pt of curve) {
      if (-pt.aimYCm > maxGapBelowCm) {
        maxGapBelowCm = -pt.aimYCm;
        maxGapDistM = pt.distanceM;
      }
    }

    return {
      pointWeightGrains: pw,
      isCurrent: pw === params.pointWeightGrains,
      totalMassGrains: foc.totalMassGrains,
      speedMs,
      speedFps: speedMs * MPS_TO_FPS,
      focPct: foc.focPct,
      focStatus: foc.statusLabel,
      gap18mCm,
      gap30mCm,
      maxGapBelowCm,
      maxGapDistM,
      pointOnDistanceM,
      curve,
    };
  });
}

/** Generate full-distance Gap Range Card (10m–60m) */
export function generateGapRangeCard(
  params: GapBallisticParams,
  solution: GapBallisticSolution,
  distances: number[] = [10, 15, 18, 20, 25, 30, 35, 40, 45, 50, 60]
): GapRangeCardRow[] {
  const v0 = solution.effectiveSpeedMs;
  const dragK = solution.dragFactorK;
  const eyeToNockM = params.eyeToNockCm / 100;
  const arrowLengthM = params.arrowLengthCm / 100;
  const slopeRad = (params.slopeDeg * Math.PI) / 180;

  return distances.map((d) => {
    const hitPitch = solveHitPitchRad(v0, dragK, eyeToNockM, d, slopeRad);
    const hitSim = simulateCalmFlight(v0, dragK, eyeToNockM, d, slopeRad, hitPitch, false);
    const aimYCm = computeTipAimYCm(hitPitch, slopeRad, eyeToNockM, arrowLengthM, d);

    const poPitch = computeLaunchPitchForTipAimRad(0, slopeRad, eyeToNockM, arrowLengthM, d);
    const poSim = simulateCalmFlight(v0, dragK, eyeToNockM, d, slopeRad, poPitch, false);

    let note = '低瞄（靶心下方）';
    if (Math.abs(aimYCm) <= 10) {
      note = '接近实瞄归零';
    } else if (aimYCm > 10) {
      note = '高瞄（超过归零距）';
    } else if (Math.abs(d - solution.maxGapDistanceM) <= 3) {
      note = '最大差距峰顶区';
    }

    return {
      distanceM: d,
      flightTimeS: hitSim.flightTimeS,
      terminalSpeedMs: hitSim.terminalSpeedMs,
      speedRetentionPct: (hitSim.terminalSpeedMs / v0) * 100,
      aimYCm,
      aimHeightAboveGroundCm: params.targetCenterHeightCm + aimYCm,
      bullseyeAimImpactYCm: poSim.impactYCm,
      note,
    };
  });
}

/** Speed of sound in dry air (m/s) as a function of Celsius temperature */
export function computeSpeedOfSound(temperatureC: number): number {
  return 331.3 + 0.606 * temperatureC;
}

/** Invert calm-air acoustic time-of-flight into true initial arrow speed via RK4 bisection */
export function solveAcousticSpeed(
  params: GapBallisticParams,
  testDistanceM: number,
  micDistanceFromArcherM: number,
  measuredDeltaTS: number
): AcousticSpeedResult {
  const speedOfSoundMs = computeSpeedOfSound(params.temperatureC);
  const clampedMic = Math.max(0, Math.min(testDistanceM, micDistanceFromArcherM));
  const soundDelayBiasS = (testDistanceM - 2 * clampedMic) / speedOfSoundMs;
  const trueFlightTimeS = measuredDeltaTS - soundDelayBiasS;

  if (trueFlightTimeS <= 0.03) {
    return {
      speedOfSoundMs,
      soundDelayBiasS,
      trueFlightTimeS,
      averageSpeedMs: 0,
      initialSpeedMs: 0,
      initialSpeedFps: 0,
      isValid: false,
      warning: '扣除声速传播延迟后飞行时间过短，请检查两个标记点位置或测试距离。',
    };
  }

  const averageSpeedMs = testDistanceM / trueFlightTimeS;
  if (averageSpeedMs < 20 || averageSpeedMs > 135) {
    return {
      speedOfSoundMs,
      soundDelayBiasS,
      trueFlightTimeS,
      averageSpeedMs,
      initialSpeedMs: averageSpeedMs,
      initialSpeedFps: averageSpeedMs * MPS_TO_FPS,
      isValid: false,
      warning:
        averageSpeedMs < 20
          ? '推算箭速过低（< 65 fps），可能误选了回声或后续杂音。'
          : '推算箭速过高（> 440 fps），请核对测试靶距与麦克风位置。',
    };
  }

  const totalMass = getTotalArrowMassGrains(params);
  const { dragFactorK } = computeArrowDragK(
    totalMass,
    params.shaftDiameterMm,
    params.fletching,
    params.altitudeM,
    params.temperatureC
  );
  const eyeToNockM = params.eyeToNockCm / 100;

  let lowV = Math.max(20, averageSpeedMs * 0.85);
  let highV = Math.min(145, averageSpeedMs * 1.35 + 10);

  for (let i = 0; i < 22; i++) {
    const midV = 0.5 * (lowV + highV);
    const pitch = solveHitPitchRad(midV, dragFactorK, eyeToNockM, testDistanceM, 0);
    const sim = simulateCalmFlight(midV, dragFactorK, eyeToNockM, testDistanceM, 0, pitch, false);
    if (sim.flightTimeS > trueFlightTimeS) {
      lowV = midV;
    } else {
      highV = midV;
    }
  }

  const initialSpeedMs = 0.5 * (lowV + highV);
  return {
    speedOfSoundMs,
    soundDelayBiasS,
    trueFlightTimeS,
    averageSpeedMs,
    initialSpeedMs,
    initialSpeedFps: initialSpeedMs * MPS_TO_FPS,
    isValid: true,
  };
}

/** Auto-detect release (T1) and impact (T2) acoustic peaks in a recorded PCM buffer */
export function detectShotPeaks(
  samples: Float32Array,
  sampleRate: number,
  minDeltaS: number,
  maxDeltaS: number
): { t1Sec: number; t2Sec: number; foundPair: boolean } {
  const durationS = samples.length / sampleRate;
  if (samples.length === 0 || durationS < 0.05) {
    return { t1Sec: 0, t2Sec: Math.min(0.3, durationS), foundPair: false };
  }

  const binMs = 2;
  const binSamples = Math.max(1, Math.floor((sampleRate * binMs) / 1000));
  const numBins = Math.floor(samples.length / binSamples);
  const env = new Float32Array(numBins);

  let maxEnv = 0;
  let sumEnv = 0;
  for (let b = 0; b < numBins; b++) {
    let acc = 0;
    const start = b * binSamples;
    const end = Math.min(samples.length, start + binSamples);
    for (let i = start; i < end; i++) {
      const v = samples[i];
      acc += v * v;
    }
    const rms = Math.sqrt(acc / (end - start));
    env[b] = rms;
    if (rms > maxEnv) maxEnv = rms;
    sumEnv += rms;
  }

  const avgEnv = sumEnv / Math.max(1, numBins);
  if (maxEnv < 1e-4) {
    return {
      t1Sec: durationS * 0.25,
      t2Sec: Math.min(durationS * 0.75, durationS * 0.25 + (minDeltaS + maxDeltaS) * 0.5),
      foundPair: false,
    };
  }

  const onset = new Float32Array(numBins);
  const lookback = 8;
  for (let b = 0; b < numBins; b++) {
    let floor = avgEnv * 0.5;
    if (b >= lookback) {
      let s = 0;
      for (let k = b - lookback; k < b; k++) s += env[k];
      floor = s / lookback;
    }
    onset[b] = Math.max(0, env[b] - floor * 1.15);
  }

  const refractoryBins = Math.ceil(45 / binMs);
  const threshold = Math.max(avgEnv * 1.8, maxEnv * 0.14);
  const candidates: Array<{ bin: number; score: number }> = [];

  for (let b = 1; b < numBins - 1; b++) {
    if (onset[b] >= threshold && onset[b] >= onset[b - 1] && onset[b] >= onset[b + 1]) {
      const last = candidates[candidates.length - 1];
      if (last && b - last.bin < refractoryBins) {
        if (onset[b] > last.score) {
          last.bin = b;
          last.score = onset[b];
        }
      } else {
        candidates.push({ bin: b, score: onset[b] });
      }
    }
  }

  let bestScore = -1;
  let bestI = -1;
  let bestJ = -1;

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const dt = ((candidates[j].bin - candidates[i].bin) * binMs) / 1000;
      if (dt >= minDeltaS && dt <= maxDeltaS) {
        const pairScore = candidates[i].score * candidates[j].score;
        if (pairScore > bestScore) {
          bestScore = pairScore;
          bestI = candidates[i].bin;
          bestJ = candidates[j].bin;
        }
      }
    }
  }

  const refineOnsetSec = (peakBin: number) => {
    const peakVal = env[peakBin];
    let edgeBin = peakBin;
    for (let k = peakBin; k >= Math.max(0, peakBin - 6); k--) {
      if (env[k] < peakVal * 0.28) {
        edgeBin = Math.min(peakBin, k + 1);
        break;
      }
      edgeBin = k;
    }
    return (edgeBin * binMs) / 1000;
  };

  if (bestI >= 0 && bestJ >= 0) {
    return {
      t1Sec: refineOnsetSec(bestI),
      t2Sec: refineOnsetSec(bestJ),
      foundPair: true,
    };
  }

  let strongestBin = 0;
  for (let b = 1; b < numBins; b++) {
    if (onset[b] > onset[strongestBin]) strongestBin = b;
  }
  const t1 = refineOnsetSec(strongestBin);
  const nominalDt = Math.min(maxDeltaS, Math.max(minDeltaS, (minDeltaS + maxDeltaS) * 0.45));
  return {
    t1Sec: t1,
    t2Sec: Math.min(durationS - 0.01, t1 + nominalDt),
    foundPair: false,
  };
}
