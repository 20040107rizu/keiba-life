import type { HorseView, LegLine, PhotoRegions, Region } from './horse-art';

// Artwork coordinates in fractions of the exported WebP frame.
const repeated = (marks: PhotoRegions) => Array.from({length:6},()=>marks);
const marks = (cap: Region, silks: Region, saddle?: Region, hood?: Region, blaze?: Region): PhotoRegions =>
 ({cap,silks,saddle,hood,blaze});

// 四肢の白を塗る線：左前・右前・左後・右後 の順に [蹄冠の x, y, 膝（飛節）の x, y, 太さ（幅に対する割合）]。太さ 0 はその脚が写っていない
const L = (...legs: LegLine[]) => legs;
const legLines: Partial<Record<HorseView, LegLine[]>> = {
 portrait: L([0.53,0.885,0.528,0.69,0.017], [0.578,0.895,0.575,0.69,0.018], [0.296,0.885,0.27,0.69,0.018], [0.218,0.895,0.205,0.69,0.019]),
 charge: L([0.585,0.83,0.66,0.7,0.022], [0.795,0.915,0.765,0.7,0.024], [0.48,0.9,0.455,0.8,0.016], [0.535,0.905,0.515,0.78,0.022]),
 side: L([0.632,0.874,0.719,0.814,0.016], [0.935,0.846,0.854,0.737,0.016], [0.049,0.83,0.178,0.69,0.016], [0.081,0.9,0.162,0.72,0.016]),
 side2: L([0.589,0.853,0.703,0.768,0.016], [0.681,0.892,0.762,0.783,0.016], [0.459,0.892,0.324,0.8,0.016], [0.481,0.9,0.362,0.8,0.016]),
 front: L([0.492,0.925,0.49,0.72,0.02], [0.452,0.89,0.447,0.65,0.02], [0,0,0,0,0], [0,0,0,0,0]),
 rear: L([0,0,0,0,0], [0,0,0,0,0], [0.462,0.9,0.455,0.68,0.024], [0.553,0.85,0.55,0.66,0.022]),
};
const withLegs = (view: HorseView, list: PhotoRegions[]) => list.map(m => ({ ...m, legs: legLines[view] }));

export const horsePhotoRegions: Partial<Record<HorseView, PhotoRegions[]>> = {
 portrait: withLegs('portrait', repeated(marks(
  [0.402,0.003,0.487,0.080], [0.385,0.102,0.555,0.293],
  undefined, [0.735,0.147,0.784,0.270], [0.741,0.155,0.782,0.254],
 ))),
 charge: withLegs('charge', repeated(marks(
  [0.565,0.006,0.665,0.104], [0.472,0.065,0.634,0.287],
  [0.368,0.405,0.442,0.529], [0.730,0.118,0.815,0.302], [0.747,0.131,0.784,0.263],
 ))),
 side: withLegs('side', repeated(marks(
  [0.620,0.163,0.717,0.255], [0.479,0.212,0.663,0.446],
  [0.455,0.482,0.520,0.579], [0.841,0.295,0.930,0.470], [0.858,0.300,0.899,0.416],
 ))),
 side2: withLegs('side2', repeated(marks(
  [0.582,0.068,0.697,0.177], [0.414,0.142,0.636,0.404],
  [0.389,0.417,0.463,0.547], [0.842,0.262,0.918,0.429], [0.854,0.271,0.894,0.400],
 ))),
 front: withLegs('front', repeated(marks(
  [0.453,0.019,0.545,0.113], [0.382,0.086,0.608,0.326],
  undefined, [0.464,0.211,0.539,0.402], [0.481,0.231,0.519,0.353],
 ))),
 rear: withLegs('rear', repeated(marks([0.448,0.022,0.563,0.099], [0.418,0.080,0.600,0.261]))),
};
