import { IMG_001_025 } from './img-001-025';
import { IMG_026_050 } from './img-026-050';
import { IMG_051_075 } from './img-051-075';
import { IMG_076_100 } from './img-076-100';
import { IMG_101_125 } from './img-101-125';

export const CARD_IMAGES: Record<string, string> = {
  ...IMG_001_025,
  ...IMG_026_050,
  ...IMG_051_075,
  ...IMG_076_100,
  ...IMG_101_125,
};

/** Returns the illustration (data URI) of a built-in card, or undefined. */
export function cardImage(id: number): string | undefined {
  return CARD_IMAGES[String(id).padStart(3, "0")];
}
