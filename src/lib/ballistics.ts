export type FletchingType = 'spin' | 'vane' | 'feather';
export type TargetFaceSize = 40 | 60 | 80 | 122;

export interface BallisticParams {
  /** Arrow initial launch speed in m/s */
  initialSpeedMs: number;
  /** Arrow total mass in grains (1 gr = 0.06479891 g) */
  arrowMassGrains: number;
  /** Arrow outer shaft diameter in mm */
  shaftDiameterMm: number;
  /** Fletching drag profile */
  fletching: FletchingType;
  /** Vertical offset from eye/peep sight line down to arrow rest in cm */
  sightOffsetCm: number;
  /** Horizontal distance from eye to sight pin in cm */
  eyeToSightCm: number;
  /** Line-of-sight distance to target in meters */
  targetDistanceM: number;
  /** Sight zeroing distance on flat ground in calm wind (meters) */
  zeroDistanceM: number;
  /** Terrain slope angle in degrees (+ uphill, - downhill) */
  slopeDeg: number;
  /** Wind speed in m/s */
  windSpeedMs: number;
  /**
   * Wind incoming direction in degrees (clock convention):
   * 0° (12 o'clock) = pure headwind (blowing from target toward archer)
   * 90° (3 o'clock) = from right (pushes arrow left)
   * 180° (6 o'clock) = pure tailwind (blowing from archer toward target)
   * 270° (9 o'clock) = from left (pushes arrow right)
   */
  windAngleDeg: number;
  /** Air temperature in Celsius */
  temperatureC: number;
  /** Range altitude above sea level in meters */
  altitudeM: number;
  /** Standard World Archery target face diameter in cm */
  targetFaceCm: TargetFaceSize;
}

export interface TrajectoryPoint {
  /** Flight time in seconds */
  t: number;
  /** Horizontal distance along ground (m) */
  x: number;
  /** World vertical height relative to eye/sight origin (m) */
  y: number;
  /** Lateral deviation in meters (+ right, - left) */
  z: number;
  /** Distance projected along line-of-sight (m) */
  losDist: number;
  /** Perpendicular height relative to line-of-sight (m) */
  losHeight: number;
  /** Instantaneous ground-frame speed (m/s) */
  speed: number;
  /** Gravity drop below initial launch tangent line (m, positive downward) */
  dropFromBore: number;
}

export interface TargetCoordinate {
  /** Horizontal offset on target face in cm (+ right, - left) */
  xCm: number;
  /** Vertical offset on target face in cm (+ high, - low) */
  yCm: number;
  /** Radial distance from center in cm */
  radiusCm: number;
  /** Offset expressed in target rings */
  ringsOffset: number;
  /** Predicted World Archery ring score label */
  scoreLabel: string;
  /** Numeric ring score (0 for miss, 10 for 10/X) */
  scoreNumeric: number;
}

export interface SightAdjustment {
  /** Sight pin horizontal shift in mm (+ move right, - move left; follows miss direction) */
  horizontalMm: number;
  /** Sight pin vertical shift in mm (+ move up, - move down; follows miss direction) */
  verticalMm: number;
  /** Clicks assuming 0.1mm per micrometer click */
  horizontalClicks: number;
  verticalClicks: number;
}

export interface BallisticSolution {
  /** Zeroed launch elevation angle relative to line-of-sight in degrees */
  zeroPinAngleDeg: number;
  /** Actual launch pitch angle in world coordinates (degrees) */
  launchPitchDeg: number;
  /** Air density (kg/m³) */
  airDensity: number;
  /** Effective aerodynamic drag factor k (1/m) */
  dragFactorK: number;
  /** Crosswind component (m/s, + blowing right, - blowing left) */
  crosswindMs: number;
  /** Head/Tailwind component (m/s, + tailwind, - headwind) */
  headTailwindMs: number;
  /** Calm-weather zeroed trajectory at current distance & slope */
  calmTrajectory: TrajectoryPoint[];
  /** Actual wind-affected trajectory when aiming dead center (X-ring) */
  windTrajectory: TrajectoryPoint[];
  /** Compensated trajectory when aiming at the recommended hold-off point */
  compensatedTrajectory: TrajectoryPoint[];
  /** Impact on target face if archer aims dead center with current zeroed sight */
  centerAimImpact: TargetCoordinate;
  /** Recommended hold-off aim point on target face to hit X-ring */
  recommendedAimPoint: TargetCoordinate;
  /** Micrometer sight pin adjustment ("Follow the arrow" rule) */
  sightAdjustment: SightAdjustment;
  /** Key flight telemetry for windTrajectory */
  flightTimeS: number;
  terminalSpeedMs: number;
  kineticEnergyJ: number;
  momentumNs: number;
  maxApexAboveLosM: number;
  totalGravityDropCm: number;
  /** Wind-only vertical shift vs calm reference (cm) */
  windVerticalShiftCm: number;
  /** Slope-only vertical shift vs flat ground (cm) */
  slopeVerticalShiftCm: number;
}

export interface SightTapeRow {
  distanceM: number;
  flightTimeS: number;
  terminalSpeedMs: number;
  speedRetentionPct: number;
  dropBelowZeroLineCm: number;
  sightScaleMm: number;
  windDriftCm: number;
  windDriftRings: number;
  uncompensatedScore: string;
}

const GRAVITY = 9.80665;
const GRAINS_TO_KG = 0.00006479891;
export const MPS_TO_FPS = 3.280839895;
export const FPS_TO_MPS = 1 / MPS_TO_FPS;

/** Compute air density (kg/m^3) from altitude (m) and temperature (C) */
export function computeAirDensity(altitudeM: number, temperatureC: number): number {
  const clampedAlt = Math.max(-500, Math.min(6000, altitudeM));
  const pressurePa = 101325 * Math.pow(1 - 2.25577e-5 * clampedAlt, 5.25588);
  const tempK = Math.max(220, temperatureC + 273.15);
  return pressurePa / (287.058 * tempK);
}

/** Compute effective ballistic drag coefficient k (1/m) for an arrow */
export function computeArrowDragK(params: BallisticParams): {
  airDensity: number;
  dragFactorK: number;
} {
  const airDensity = computeAirDensity(params.altitudeM, params.temperatureC);
  const massKg = Math.max(0.005, params.arrowMassGrains * GRAINS_TO_KG);

  // Calibrated effective drag area (Cd * A_ref) against World Archery / Easton outdoor charts
  const shaftEffectiveArea = 1.85e-5 * Math.pow(params.shaftDiameterMm / 4.2, 1.15);
  let fletchEffectiveArea = 5.4e-5; // spin vanes
  if (params.fletching === 'vane') {
    fletchEffectiveArea = 7.8e-5;
  } else if (params.fletching === 'feather') {
    fletchEffectiveArea = 13.5e-5;
  }

  const dragFactorK = (airDensity * (shaftEffectiveArea + fletchEffectiveArea)) / (2 * massKg);
  return { airDensity, dragFactorK };
}

/** Convert radial offset (cm) on a standard WA 10-ring target face to ring score */
export function evaluateTargetCoord(
  xCm: number,
  yCm: number,
  targetFaceCm: TargetFaceSize
): TargetCoordinate {
  const ringWidthCm = targetFaceCm / 20;
  const radiusCm = Math.hypot(xCm, yCm);
  const ringsOffset = radiusCm / ringWidthCm;

  let scoreLabel = 'M 脱靶';
  let scoreNumeric = 0;

  if (radiusCm <= ringWidthCm * 0.5) {
    scoreLabel = 'X (10环)';
    scoreNumeric = 10;
  } else if (radiusCm <= ringWidthCm * 10) {
    const ring = Math.max(1, 11 - Math.ceil(radiusCm / ringWidthCm));
    scoreLabel = `${ring} 环`;
    scoreNumeric = ring;
  }

  return {
    xCm,
    yCm,
    radiusCm,
    ringsOffset,
    scoreLabel,
    scoreNumeric,
  };
}

/** Decompose incoming wind vector into downrange (wx) and crosswind (wz) components */
export function decomposeWind(windSpeedMs: number, windAngleDeg: number): {
  wx: number;
  wz: number;
} {
  const rad = (windAngleDeg * Math.PI) / 180;
  // 0 deg = from 12 o'clock (headwind => wx < 0), 90 deg = from 3 o'clock (pushes left => wz < 0)
  return {
    wx: -windSpeedMs * Math.cos(rad),
    wz: -windSpeedMs * Math.sin(rad),
  };
}

interface SimRunResult {
  points: TrajectoryPoint[];
  impactXCm: number;
  impactYCm: number;
  flightTimeS: number;
  terminalSpeedMs: number;
  maxApexAboveLosM: number;
  totalGravityDropCm: number;
}

/**
 * 4th-order Runge-Kutta 3D aerodynamic arrow flight integrator.
 * Launches arrow from sight-offset rest with pitch (rad) and yaw (rad) relative to horizontal world frame.
 */
function simulateFlight(
  v0: number,
  dragK: number,
  sightOffsetM: number,
  targetDistM: number,
  slopeRad: number,
  launchPitchRad: number,
  launchYawRad: number,
  wx: number,
  wz: number,
  recordPoints: boolean
): SimRunResult {
  const cosSlope = Math.cos(slopeRad);
  const sinSlope = Math.sin(slopeRad);

  // Initial arrow position perpendicular below eye/sight origin
  let x = sightOffsetM * sinSlope;
  let y = -sightOffsetM * cosSlope;
  let z = 0;

  const cosPitch = Math.cos(launchPitchRad);
  const sinPitch = Math.sin(launchPitchRad);
  const cosYaw = Math.cos(launchYawRad);
  const sinYaw = Math.sin(launchYawRad);

  let vx = v0 * cosPitch * cosYaw;
  let vy = v0 * sinPitch;
  let vz = v0 * cosPitch * sinYaw;

  const initX = x;
  const initY = y;
  const initVx = vx;
  const initVy = vy;

  const dt = 0.004;
  let t = 0;
  const maxTime = 6.0;
  const sampleInterval = recordPoints ? Math.max(1, Math.floor(targetDistM / 35)) : 99999;

  const points: TrajectoryPoint[] = [];
  let maxApexAboveLosM = -sightOffsetM;

  const pushPoint = (
    ct: number,
    cx: number,
    cy: number,
    cz: number,
    cvx: number,
    cvy: number,
    cvz: number
  ) => {
    const losDist = cx * cosSlope + cy * sinSlope;
    const losHeight = -cx * sinSlope + cy * cosSlope;
    if (losHeight > maxApexAboveLosM) {
      maxApexAboveLosM = losHeight;
    }
    if (!recordPoints) return;

    // Straight tangent height if gravity did not act at this x
    const boreY = initY + (initVy / Math.max(0.1, initVx)) * (cx - initX);
    const dropFromBore = Math.max(0, boreY - cy);

    points.push({
      t: ct,
      x: cx,
      y: cy,
      z: cz,
      losDist,
      losHeight,
      speed: Math.hypot(cvx, cvy, cvz),
      dropFromBore,
    });
  };

  pushPoint(0, x, y, z, vx, vy, vz);

  const deriv = (cvx: number, cvy: number, cvz: number) => {
    const rvx = cvx - wx;
    const rvy = cvy;
    const rvz = cvz - wz;
    const vRel = Math.hypot(rvx, rvy, rvz);
    // Crosswind acts slightly stronger laterally due to arrow weathercocking & vane side area
    const ax = -dragK * vRel * rvx;
    const ay = -GRAVITY - dragK * vRel * rvy;
    const az = -dragK * 1.12 * vRel * rvz;
    return { ax, ay, az };
  };

  let prevLosDist = x * cosSlope + y * sinSlope;
  let stepCount = 0;

  while (t < maxTime) {
    const d1 = deriv(vx, vy, vz);
    const k1vx = d1.ax;
    const k1vy = d1.ay;
    const k1vz = d1.az;

    const vx2 = vx + 0.5 * dt * k1vx;
    const vy2 = vy + 0.5 * dt * k1vy;
    const vz2 = vz + 0.5 * dt * k1vz;
    const d2 = deriv(vx2, vy2, vz2);

    const vx3 = vx + 0.5 * dt * d2.ax;
    const vy3 = vy + 0.5 * dt * d2.ay;
    const vz3 = vz + 0.5 * dt * d2.az;
    const d3 = deriv(vx3, vy3, vz3);

    const vx4 = vx + dt * d3.ax;
    const vy4 = vy + dt * d3.ay;
    const vz4 = vz + dt * d3.az;
    const d4 = deriv(vx4, vy4, vz4);

    const nx = x + (dt / 6) * (vx + 2 * vx2 + 2 * vx3 + vx4);
    const ny = y + (dt / 6) * (vy + 2 * vy2 + 2 * vy3 + vy4);
    const nz = z + (dt / 6) * (vz + 2 * vz2 + 2 * vz3 + vz4);

    const nvx = vx + (dt / 6) * (k1vx + 2 * d2.ax + 2 * d3.ax + d4.ax);
    const nvy = vy + (dt / 6) * (k1vy + 2 * d2.ay + 2 * d3.ay + d4.ay);
    const nvz = vz + (dt / 6) * (k1vz + 2 * d2.az + 2 * d3.az + d4.az);
    const nt = t + dt;

    const nextLosDist = nx * cosSlope + ny * sinSlope;

    if (nextLosDist >= targetDistM) {
      const frac =
        nextLosDist > prevLosDist
          ? (targetDistM - prevLosDist) / (nextLosDist - prevLosDist)
          : 0;
      const fx = x + frac * (nx - x);
      const fy = y + frac * (ny - y);
      const fz = z + frac * (nz - z);
      const fvx = vx + frac * (nvx - vx);
      const fvy = vy + frac * (nvy - vy);
      const fvz = vz + frac * (nvz - vz);
      const ft = t + frac * dt;

      pushPoint(ft, fx, fy, fz, fvx, fvy, fvz);

      const targetX = targetDistM * cosSlope;
      const targetY = targetDistM * sinSlope;
      const dx = fx - targetX;
      const dy = fy - targetY;
      // Project onto target face "Up" vector (-sinSlope, cosSlope)
      const impactYCm = (-dx * sinSlope + dy * cosSlope) * 100;
      const impactXCm = fz * 100;

      const boreY = initY + (initVy / Math.max(0.1, initVx)) * (fx - initX);
      const totalGravityDropCm = Math.max(0, (boreY - fy) * 100);

      return {
        points,
        impactXCm,
        impactYCm,
        flightTimeS: ft,
        terminalSpeedMs: Math.hypot(fvx, fvy, fvz),
        maxApexAboveLosM,
        totalGravityDropCm,
      };
    }

    x = nx;
    y = ny;
    z = nz;
    vx = nvx;
    vy = nvy;
    vz = nvz;
    t = nt;
    prevLosDist = nextLosDist;
    stepCount++;

    const losHeight = -x * sinSlope + y * cosSlope;
    if (losHeight > maxApexAboveLosM) {
      maxApexAboveLosM = losHeight;
    }

    if (recordPoints && stepCount % sampleInterval === 0) {
      pushPoint(t, x, y, z, vx, vy, vz);
    }

    // Guard if arrow drops completely below ground without reaching distance
    if (vx <= 0.5 || y < -120) {
      break;
    }
  }

  const targetX = targetDistM * cosSlope;
  const targetY = targetDistM * sinSlope;
  const impactYCm = (-(x - targetX) * sinSlope + (y - targetY) * cosSlope) * 100;
  const boreY = initY + (initVy / Math.max(0.1, initVx)) * (x - initX);

  return {
    points,
    impactXCm: z * 100,
    impactYCm,
    flightTimeS: t,
    terminalSpeedMs: Math.hypot(vx, vy, vz),
    maxApexAboveLosM,
    totalGravityDropCm: Math.max(0, (boreY - y) * 100),
  };
}

/** Solve exact calm-weather sight elevation angle (rad) to hit dead center at zeroDistM on flat ground */
export function solveZeroPinAngleRad(
  v0: number,
  dragK: number,
  sightOffsetM: number,
  zeroDistM: number
): number {
  let low = -0.05;
  let high = 0.65; // ~37 degrees max

  for (let i = 0; i < 26; i++) {
    const mid = 0.5 * (low + high);
    const res = simulateFlight(v0, dragK, sightOffsetM, zeroDistM, 0, mid, 0, 0, 0, false);
    if (res.impactYCm < 0) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return 0.5 * (low + high);
}

/** Simulate a shot when the archer places their sight pin at custom (aimXCm, aimYCm) on the target face */
export function simulateCustomAim(
  params: BallisticParams,
  zeroPinAngleRad: number,
  dragFactorK: number,
  aimXCm: number,
  aimYCm: number,
  recordPoints = false
): { impact: TargetCoordinate; sim: SimRunResult } {
  const sightOffsetM = params.sightOffsetCm / 100;
  const slopeRad = (params.slopeDeg * Math.PI) / 180;
  const { wx, wz } = decomposeWind(params.windSpeedMs, params.windAngleDeg);

  const deltaPitch = Math.atan2(aimYCm / 100, params.targetDistanceM);
  const deltaYaw = Math.atan2(aimXCm / 100, params.targetDistanceM);

  const sim = simulateFlight(
    params.initialSpeedMs,
    dragFactorK,
    sightOffsetM,
    params.targetDistanceM,
    slopeRad,
    slopeRad + zeroPinAngleRad + deltaPitch,
    deltaYaw,
    wx,
    wz,
    recordPoints
  );

  return {
    impact: evaluateTargetCoord(sim.impactXCm, sim.impactYCm, params.targetFaceCm),
    sim,
  };
}

/** Main solver: computes full trajectories, impact, hold-off aim point, and micrometer sight adjustment */
export function solveBallistics(params: BallisticParams): BallisticSolution {
  const { airDensity, dragFactorK } = computeArrowDragK(params);
  const sightOffsetM = params.sightOffsetCm / 100;
  const slopeRad = (params.slopeDeg * Math.PI) / 180;
  const { wx, wz } = decomposeWind(params.windSpeedMs, params.windAngleDeg);

  // 1. Solve calm-weather flat-ground sight zero angle
  const zeroPinAngleRad = solveZeroPinAngleRad(
    params.initialSpeedMs,
    dragFactorK,
    sightOffsetM,
    params.zeroDistanceM
  );

  // 2. Calm reference at current distance & slope (zero wind)
  const calmSim = simulateFlight(
    params.initialSpeedMs,
    dragFactorK,
    sightOffsetM,
    params.targetDistanceM,
    slopeRad,
    slopeRad + zeroPinAngleRad,
    0,
    0,
    0,
    true
  );

  // Also flat-ground calm impact at current distance to isolate slope effect
  const flatCalmSim = simulateFlight(
    params.initialSpeedMs,
    dragFactorK,
    sightOffsetM,
    params.targetDistanceM,
    0,
    zeroPinAngleRad,
    0,
    0,
    0,
    false
  );

  // 3. Actual wind-affected shot when aiming straight at target center (0, 0)
  const windSim = simulateFlight(
    params.initialSpeedMs,
    dragFactorK,
    sightOffsetM,
    params.targetDistanceM,
    slopeRad,
    slopeRad + zeroPinAngleRad,
    0,
    wx,
    wz,
    true
  );

  const centerAimImpact = evaluateTargetCoord(
    windSim.impactXCm,
    windSim.impactYCm,
    params.targetFaceCm
  );

  // 4. Iteratively solve exact Hold-Off aim point (aimXCm, aimYCm) to land at (0, 0)
  let aimXCm = -windSim.impactXCm;
  let aimYCm = -windSim.impactYCm;

  for (let iter = 0; iter < 5; iter++) {
    const trial = simulateCustomAim(params, zeroPinAngleRad, dragFactorK, aimXCm, aimYCm, false);
    const errX = trial.sim.impactXCm;
    const errY = trial.sim.impactYCm;
    if (Math.hypot(errX, errY) < 0.02) break;
    aimXCm -= errX;
    aimYCm -= errY;
  }

  const compensatedRun = simulateCustomAim(
    params,
    zeroPinAngleRad,
    dragFactorK,
    aimXCm,
    aimYCm,
    true
  );

  const recommendedAimPoint = evaluateTargetCoord(aimXCm, aimYCm, params.targetFaceCm);

  // 5. Sight micrometer adjustment ("Follow the Arrow": move pin toward the miss)
  // deltaSight (mm) = impactOffset (mm) * (eyeToSightM / targetDistM)
  const scaleRatio = (params.eyeToSightCm / 100) / Math.max(1, params.targetDistanceM);
  const horizontalMm = windSim.impactXCm * 10 * scaleRatio;
  const verticalMm = windSim.impactYCm * 10 * scaleRatio;

  const massKg = params.arrowMassGrains * GRAINS_TO_KG;
  const kineticEnergyJ = 0.5 * massKg * windSim.terminalSpeedMs * windSim.terminalSpeedMs;
  const momentumNs = massKg * windSim.terminalSpeedMs;

  return {
    zeroPinAngleDeg: (zeroPinAngleRad * 180) / Math.PI,
    launchPitchDeg: ((slopeRad + zeroPinAngleRad) * 180) / Math.PI,
    airDensity,
    dragFactorK,
    crosswindMs: wz,
    headTailwindMs: wx,
    calmTrajectory: calmSim.points,
    windTrajectory: windSim.points,
    compensatedTrajectory: compensatedRun.sim.points,
    centerAimImpact,
    recommendedAimPoint,
    sightAdjustment: {
      horizontalMm,
      verticalMm,
      horizontalClicks: Math.round(horizontalMm * 10),
      verticalClicks: Math.round(verticalMm * 10),
    },
    flightTimeS: windSim.flightTimeS,
    terminalSpeedMs: windSim.terminalSpeedMs,
    kineticEnergyJ,
    momentumNs,
    maxApexAboveLosM: windSim.maxApexAboveLosM,
    totalGravityDropCm: windSim.totalGravityDropCm,
    windVerticalShiftCm: windSim.impactYCm - calmSim.impactYCm,
    slopeVerticalShiftCm: calmSim.impactYCm - flatCalmSim.impactYCm,
  };
}

/** Generate a complete multi-distance Sight Tape & Wind Drift Table */
export function generateSightTape(
  params: BallisticParams,
  distances: number[] = [10, 18, 20, 30, 40, 50, 60, 70, 80, 90]
): SightTapeRow[] {
  const { dragFactorK } = computeArrowDragK(params);
  const sightOffsetM = params.sightOffsetCm / 100;
  const { wx, wz } = decomposeWind(params.windSpeedMs, params.windAngleDeg);

  // Reference sight pin angle at 18m (indoor baseline) for relative sight tape mm scale
  const refAngle18 = solveZeroPinAngleRad(params.initialSpeedMs, dragFactorK, sightOffsetM, 18);
  const currentZeroAngle = solveZeroPinAngleRad(
    params.initialSpeedMs,
    dragFactorK,
    sightOffsetM,
    params.zeroDistanceM
  );
  const ringWidthCm = params.targetFaceCm / 20;

  return distances.map((d) => {
    const exactZeroRad = solveZeroPinAngleRad(params.initialSpeedMs, dragFactorK, sightOffsetM, d);
    // Relative sight scale downward from 18m mark (mm on sight bar)
    const sightScaleMm = (Math.tan(exactZeroRad) - Math.tan(refAngle18)) * params.eyeToSightCm * 10;

    // Flight when zeroed specifically for distance d, under current wind
    const windAtD = simulateFlight(
      params.initialSpeedMs,
      dragFactorK,
      sightOffsetM,
      d,
      0,
      exactZeroRad,
      0,
      wx,
      wz,
      false
    );

    // Drop below current zeroed sight pin at distance d (if archer does not re-dial)
    const unadjustedAtD = simulateFlight(
      params.initialSpeedMs,
      dragFactorK,
      sightOffsetM,
      d,
      0,
      currentZeroAngle,
      0,
      0,
      0,
      false
    );

    const scoreAtD = evaluateTargetCoord(windAtD.impactXCm, windAtD.impactYCm, params.targetFaceCm);

    return {
      distanceM: d,
      flightTimeS: windAtD.flightTimeS,
      terminalSpeedMs: windAtD.terminalSpeedMs,
      speedRetentionPct: (windAtD.terminalSpeedMs / params.initialSpeedMs) * 100,
      dropBelowZeroLineCm: unadjustedAtD.impactYCm,
      sightScaleMm,
      windDriftCm: windAtD.impactXCm,
      windDriftRings: Math.abs(windAtD.impactXCm) / ringWidthCm,
      uncompensatedScore: scoreAtD.scoreLabel,
    };
  });
}

/** Return Chinese Beaufort scale label for wind speed (m/s) */
export function getBeaufortLabel(windSpeedMs: number): string {
  if (windSpeedMs < 0.3) return '0级 无风';
  if (windSpeedMs < 1.6) return '1级 软风';
  if (windSpeedMs < 3.4) return '2级 轻风';
  if (windSpeedMs < 5.5) return '3级 微风';
  if (windSpeedMs < 8.0) return '4级 和风';
  if (windSpeedMs < 10.8) return '5级 清风';
  if (windSpeedMs < 13.9) return '6级 强风';
  return '7级 疾风';
}

/** Convert wind angle (0-360) to clock direction and readable Chinese description */
export function getWindDirectionLabel(angleDeg: number): {
  clockText: string;
  typeText: string;
} {
  const norm = ((angleDeg % 360) + 360) % 360;
  const hourRaw = Math.round(norm / 30) % 12;
  const hour = hourRaw === 0 ? 12 : hourRaw;

  let typeText = '斜侧风';
  if (norm <= 15 || norm >= 345) typeText = '正逆风';
  else if (norm >= 165 && norm <= 195) typeText = '正顺风';
  else if (norm >= 75 && norm <= 105) typeText = '右横风';
  else if (norm >= 255 && norm <= 285) typeText = '左横风';
  else if (norm > 15 && norm < 75) typeText = '右前逆风';
  else if (norm > 105 && norm < 165) typeText = '右后顺风';
  else if (norm > 195 && norm < 255) typeText = '左后顺风';
  else typeText = '左前逆风';

  return {
    clockText: `${hour}点钟`,
    typeText,
  };
}

export interface AcousticSpeedResult {
  /** Speed of sound in air at current temperature (m/s) */
  speedOfSoundMs: number;
  /** Sound travel time bias (t_impact_sound - t_release_sound) in seconds */
  soundDelayBiasS: number;
  /** True arrow aerodynamic flight time after removing sound propagation delay (s) */
  trueFlightTimeS: number;
  /** Straight-line average speed D / t_flight (m/s) */
  averageSpeedMs: number;
  /** Inverted launch (muzzle) speed compensating for air drag & wind (m/s) */
  initialSpeedMs: number;
  /** Inverted launch speed in FPS */
  initialSpeedFps: number;
  /** Whether the measured interval produces a physically plausible bow speed */
  isValid: boolean;
  /** Diagnostic note if out of expected archery range */
  warning?: string;
}

/** Speed of sound in dry air (m/s) as a function of Celsius temperature */
export function computeSpeedOfSound(temperatureC: number): number {
  return 331.3 + 0.606 * temperatureC;
}

/**
 * Invert measured audio time interval (t_impact_heard - t_release_heard) into true initial arrow speed.
 * Accounts for:
 *  1. Microphone placement along the range (sound propagation delay)
 *  2. Aerodynamic drag deceleration over the test distance via RK4 bisection
 */
export function solveAcousticSpeed(
  params: BallisticParams,
  testDistanceM: number,
  micDistanceFromArcherM: number,
  measuredDeltaTS: number
): AcousticSpeedResult {
  const speedOfSoundMs = computeSpeedOfSound(params.temperatureC);
  const clampedMic = Math.max(0, Math.min(testDistanceM, micDistanceFromArcherM));
  // Release sound travels d_mic; impact sound travels (D - d_mic).
  // Measured deltaT = t_flight + (D - d_mic)/c - d_mic/c = t_flight + (D - 2*d_mic)/c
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

  // Invert RK4 aerodynamic flight time to find true launch speed v0
  const { dragFactorK } = computeArrowDragK(params);
  const sightOffsetM = params.sightOffsetCm / 100;
  const { wx, wz } = decomposeWind(params.windSpeedMs, params.windAngleDeg);

  let lowV = Math.max(20, averageSpeedMs * 0.85);
  let highV = Math.min(145, averageSpeedMs * 1.35 + 10);

  for (let i = 0; i < 22; i++) {
    const midV = 0.5 * (lowV + highV);
    const zeroRad = solveZeroPinAngleRad(midV, dragFactorK, sightOffsetM, testDistanceM);
    const sim = simulateFlight(
      midV,
      dragFactorK,
      sightOffsetM,
      testDistanceM,
      0,
      zeroRad,
      0,
      wx,
      wz,
      false
    );
    // Higher initial speed => shorter flight time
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

/**
 * Automatically locate the release (T1) and impact (T2) acoustic transients in a recorded PCM buffer.
 * Searches for a high-energy onset pair separated within [minDeltaS, maxDeltaS].
 */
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

  // Compute 2ms RMS energy envelope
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

  // Onset strength = positive jump in energy over local trailing floor
  const onset = new Float32Array(numBins);
  const lookback = 8; // 16ms
  for (let b = 0; b < numBins; b++) {
    let floor = avgEnv * 0.5;
    if (b >= lookback) {
      let s = 0;
      for (let k = b - lookback; k < b; k++) s += env[k];
      floor = s / lookback;
    }
    onset[b] = Math.max(0, env[b] - floor * 1.15);
  }

  // Collect candidate local peaks separated by at least 45ms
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

  // Score candidate pairs (i, j) within valid physical delta window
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

  // Refine each peak back to its sharp rising edge (25% of peak RMS within preceding 12ms)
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

  // Fallback: place T1 at strongest onset and T2 at nominal expected midpoint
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

