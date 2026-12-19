import { Vector3 } from 'three';
import type { PieceSymbol, Square } from 'chess.js';

export const TABLE_TOP_Y = 0.786;
export const BOARD_THICKNESS = 0.017393;
export const BOARD_TOP_Y = TABLE_TOP_Y + BOARD_THICKNESS;
export const SQUARE_SIZE = 0.05788808;
export const BOARD_HALF_SIZE = 0.2766;

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export const PIECE_HEIGHTS: Record<PieceSymbol, number> = {
  k: 0.095,
  q: 0.0905,
  b: 0.0858,
  n: 0.075,
  r: 0.0605,
  p: 0.0537,
};

export function squareToIndices(square: Square): { file: number; rank: number } {
  const file = square.charCodeAt(0) - 97; // a=0 .. h=7
  const rank = parseInt(square[1], 10) - 1; // 1=0 .. 8=7
  return { file, rank };
}

export function indicesToSquare(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${RANKS[rank]}` as Square;
}

/**
 * Returns world coordinates on the board surface for a square center.
 * White sits at +Z looking toward -Z:
 *   a1 => (-3.5*S, BOARD_TOP_Y, +3.5*S)
 *   h1 => (+3.5*S, BOARD_TOP_Y, +3.5*S)
 *   a8 => (-3.5*S, BOARD_TOP_Y, -3.5*S)
 *   h8 => (+3.5*S, BOARD_TOP_Y, -3.5*S)
 */
export function squareToWorld(square: Square, yOffset = 0): Vector3 {
  const { file, rank } = squareToIndices(square);
  const x = (file - 3.5) * SQUARE_SIZE;
  const z = (3.5 - rank) * SQUARE_SIZE;
  return new Vector3(x, BOARD_TOP_Y + yOffset, z);
}

export function worldToSquare(x: number, z: number): Square | null {
  const file = Math.floor(x / SQUARE_SIZE + 4);
  const rank = Math.floor(4 - z / SQUARE_SIZE);
  return indicesToSquare(file, rank);
}

export function isLightSquare(square: Square): boolean {
  const { file, rank } = squareToIndices(square);
  return (file + rank) % 2 === 1;
}

/**
 * Positions for captured pieces neatly resting in left/right wooden side trays on the table.
 */
export function getCapturedTraySlot(capturedColor: 'w' | 'b', slotIndex: number): Vector3 {
  // White's captured black pieces sit on White's right side (+X), Black's captured white pieces on left (-X)
  const sideX = capturedColor === 'b' ? 0.365 : -0.365;
  const col = slotIndex % 2;
  const row = Math.floor(slotIndex / 2);
  const x = sideX + (col === 0 ? -0.024 : 0.024);
  const zStart = capturedColor === 'b' ? 0.21 : -0.21;
  const zDir = capturedColor === 'b' ? -1 : 1;
  const z = zStart + zDir * Math.min(row, 7) * 0.056;
  return new Vector3(x, TABLE_TOP_Y + 0.008, z);
}
