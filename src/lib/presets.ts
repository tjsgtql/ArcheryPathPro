import { GapBallisticParams } from './ballistics';

export interface EquipmentPreset {
  id: string;
  name: string;
  category: string;
  summary: string;
  params: GapBallisticParams;
}

export const DEFAULT_PRESETS: EquipmentPreset[] = [
  {
    id: 'trad-gap-baseline',
    name: '美猎 40磅（1.2m基准）',
    category: '美猎反曲 · 基准场景',
    summary: '40磅@28"美猎 · 100gr前端 · 30"箭长 · 眼尾距 8.2cm · 18m/30m 差距约 1.2m',
    params: {
      bowType: 'hunting',
      drawWeightLbs: 40,
      pointWeightGrains: 100,
      shaftGrains: 260,
      rearGrains: 30,
      arrowLengthCm: 76.2, // 30 in
      eyeToNockCm: 8.2,
      shaftDiameterMm: 6.2,
      fletching: 'feather',
      autoSpeedFromEnergy: true,
      manualSpeedMs: 53.2,
      speedCalibrationFactor: 1.0,
      virtualLimbMassGrains: 130,
      targetDistanceM: 18,
      slopeDeg: 0,
      targetFaceCm: 80,
      targetCenterHeightCm: 130,
      temperatureC: 20,
      altitudeM: 50,
    },
  },
  {
    id: 'heavy-point-foc',
    name: '250gr 重头高 FOC',
    category: '美猎反曲 · 重箭压差距',
    summary: '40磅@28" · 250gr重前端(箭头+铜座) · 明显缩短归零距并抬高远距瞄点',
    params: {
      bowType: 'hunting',
      drawWeightLbs: 40,
      pointWeightGrains: 250,
      shaftGrains: 260,
      rearGrains: 30,
      arrowLengthCm: 76.2,
      eyeToNockCm: 8.2,
      shaftDiameterMm: 6.2,
      fletching: 'feather',
      autoSpeedFromEnergy: true,
      manualSpeedMs: 46.8,
      speedCalibrationFactor: 1.0,
      virtualLimbMassGrains: 130,
      targetDistanceM: 30,
      slopeDeg: 0,
      targetFaceCm: 80,
      targetCenterHeightCm: 130,
      temperatureC: 20,
      altitudeM: 50,
    },
  },
  {
    id: 'barebow-three-under',
    name: '光弓 38磅三指下',
    category: '现代光弓 · 高靠位小差距',
    summary: '38磅光弓 · 125gr前端 · 眼尾距 5.8cm · 18m 差距缩小至约 0.6m',
    params: {
      bowType: 'ilf',
      drawWeightLbs: 38,
      pointWeightGrains: 125,
      shaftGrains: 245,
      rearGrains: 25,
      arrowLengthCm: 76.2,
      eyeToNockCm: 5.8,
      shaftDiameterMm: 5.2,
      fletching: 'vane',
      autoSpeedFromEnergy: true,
      manualSpeedMs: 56.2,
      speedCalibrationFactor: 1.0,
      virtualLimbMassGrains: 105,
      targetDistanceM: 18,
      slopeDeg: 0,
      targetFaceCm: 80,
      targetCenterHeightCm: 130,
      temperatureC: 20,
      altitudeM: 50,
    },
  },
  {
    id: 'trad-longbow-35lb',
    name: '传统弓 35磅 32"长箭',
    category: '传统弓 · 长箭几何减差距',
    summary: '35磅@28"传统弓 · 150gr前端 · 32"长箭(81.3cm) · 同步减小全距视线俯角',
    params: {
      bowType: 'trad',
      drawWeightLbs: 35,
      pointWeightGrains: 150,
      shaftGrains: 275,
      rearGrains: 30,
      arrowLengthCm: 81.3,
      eyeToNockCm: 8.2,
      shaftDiameterMm: 6.2,
      fletching: 'feather',
      autoSpeedFromEnergy: true,
      manualSpeedMs: 43.8,
      speedCalibrationFactor: 1.0,
      virtualLimbMassGrains: 160,
      targetDistanceM: 18,
      slopeDeg: 0,
      targetFaceCm: 80,
      targetCenterHeightCm: 130,
      temperatureC: 20,
      altitudeM: 50,
    },
  },
];

export const QUICK_DISTANCES = [10, 18, 25, 30, 40, 50] as const;
export const QUICK_POINT_WEIGHTS = [
  100, 125, 150, 175,
  200, 225, 250, 275,
  300, 325, 350, 375,
  400, 425, 450, 475,
  500,
] as const;
export const TARGET_FACES: Array<{ size: 40 | 60 | 80 | 122; label: string }> = [
  { size: 40, label: '40 cm' },
  { size: 60, label: '60 cm' },
  { size: 80, label: '80 cm' },
  { size: 122, label: '122 cm' },
];
