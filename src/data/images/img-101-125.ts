// Card illustrations 101-125 (cards 101-105 from the flashcards PDF; cards 106-125 AI-generated illustrations)
// Full blob was too large for one API push; published as 5 SHA-verified chunks.
import { IMG_101_125_P1 } from './img-101-125-p1';
import { IMG_101_125_P2 } from './img-101-125-p2';
import { IMG_101_125_P3 } from './img-101-125-p3';
import { IMG_101_125_P4 } from './img-101-125-p4';
import { IMG_101_125_P5 } from './img-101-125-p5';

export const IMG_101_125: Record<string, string> = {
  ...IMG_101_125_P1,
  ...IMG_101_125_P2,
  ...IMG_101_125_P3,
  ...IMG_101_125_P4,
  ...IMG_101_125_P5,
};
