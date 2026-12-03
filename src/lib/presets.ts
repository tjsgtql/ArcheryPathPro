import { BallisticParams } from './ballistics';

export interface EquipmentPreset {
  id: string;
  name: string;
  category: string;
  summary: string;
  params: BallisticParams;
}

export const DEFAULT_PRESETS: EquipmentPreset[] = [
  {
    id: 'recurve-70m',
    name: '竞技反曲 70m',
    category: '反曲弓 · 室外标准',
    summary: '40磅竞技反曲 · 细杆碳铝箭 (4.2mm) · 低阻旋羽 · 122cm靶纸',
    params: {
      initialSpeedMs: 64.0, // ~210 fps
      arrowMassGrains: 380,
      shaftDiameterMm: 4.2,
      fletching: 'spin',
      sightOffsetCm: 11.5,
      eyeToSightCm: 76,
      targetDistanceM: 70,
      zeroDistanceM: 70,
      slopeDeg: 0,
      windSpeedMs: 4.5,
      windAngleDeg: 90, // 3 o'clock right crosswind
      temperatureC: 20,
      altitudeM: 50,
      targetFaceCm: 122,
    },
  },
  {
    id: 'compound-50m',
    name: '竞技复合 50m',
    category: '复合弓 · 室外靶射',
    summary: '58磅复合弓 · 中细碳箭 (5.2mm) · 标准塑羽 · 80cm靶纸',
    params: {
      initialSpeedMs: 88.4, // ~290 fps
      arrowMassGrains: 420,
      shaftDiameterMm: 5.2,
      fletching: 'vane',
      sightOffsetCm: 13.0,
      eyeToSightCm: 78,
      targetDistanceM: 50,
      zeroDistanceM: 50,
      slopeDeg: 0,
      windSpeedMs: 4.5,
      windAngleDeg: 90,
      temperatureC: 20,
      altitudeM: 50,
      targetFaceCm: 80,
    },
  },
  {
    id: 'traditional-30m',
    name: '美猎传统 30m',
    category: '传统弓 · 室外林间',
    summary: '38磅美猎弓 · 标准碳箭 (6.2mm) · 天然真羽 · 80cm靶纸',
    params: {
      initialSpeedMs: 53.5, // ~175 fps
      arrowMassGrains: 460,
      shaftDiameterMm: 6.2,
      fletching: 'feather',
      sightOffsetCm: 14.5,
      eyeToSightCm: 72,
      targetDistanceM: 30,
      zeroDistanceM: 30,
      slopeDeg: 0,
      windSpeedMs: 3.5,
      windAngleDeg: 270, // 9 o'clock left crosswind
      temperatureC: 20,
      altitudeM: 50,
      targetFaceCm: 80,
    },
  },
  {
    id: 'indoor-18m',
    name: '室内 18m 粗杆',
    category: '室内赛 · 粗杆碳箭',
    summary: '室内18m · 9.3mm粗杆箭 · 标准塑羽 · 40cm靶纸',
    params: {
      initialSpeedMs: 59.5, // ~195 fps
      arrowMassGrains: 480,
      shaftDiameterMm: 9.3,
      fletching: 'vane',
      sightOffsetCm: 11.5,
      eyeToSightCm: 76,
      targetDistanceM: 18,
      zeroDistanceM: 18,
      slopeDeg: 0,
      windSpeedMs: 0,
      windAngleDeg: 90,
      temperatureC: 22,
      altitudeM: 50,
      targetFaceCm: 40,
    },
  },
];

export const WA_DISTANCES = [18, 30, 50, 70, 90] as const;
export const TARGET_FACES: Array<{ size: 40 | 60 | 80 | 122; label: string }> = [
  { size: 40, label: '40 cm' },
  { size: 60, label: '60 cm' },
  { size: 80, label: '80 cm' },
  { size: 122, label: '122 cm' },
];
