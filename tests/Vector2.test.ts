import { describe, expect, it } from 'vitest';
import {
  normalizeAngle,
  shortestAngleDelta,
  Vector2,
} from '../src/utils/Vector2';

describe('Vector2', () => {
  it('performs immutable addition, subtraction, scaling, and dot product', () => {
    const a = new Vector2(3, 4);
    const b = new Vector2(-1, 2);

    expect(a.add(b)).toEqual(new Vector2(2, 6));
    expect(a.sub(b)).toEqual(new Vector2(4, 2));
    expect(a.scale(2.5)).toEqual(new Vector2(7.5, 10));
    expect(a.dot(b)).toBe(5);
    // Original vectors remain unchanged
    expect(a).toEqual(new Vector2(3, 4));
  });

  it('computes length, distance, and safe normalization', () => {
    const v = new Vector2(3, 4);
    expect(v.lengthSquared()).toBe(25);
    expect(v.length()).toBeCloseTo(5);
    expect(v.distanceTo(new Vector2(3, 0))).toBeCloseTo(4);

    const unit = v.normalize();
    expect(unit.length()).toBeCloseTo(1);
    expect(unit.x).toBeCloseTo(0.6);
    expect(unit.y).toBeCloseTo(0.8);

    // Zero vector normalizes safely without NaN
    const zeroNorm = Vector2.zero().normalize();
    expect(zeroNorm.x).toBe(0);
    expect(zeroNorm.y).toBe(0);
  });

  it('clamps vector length only when exceeding maxLength', () => {
    const shortVec = new Vector2(2, 1);
    expect(shortVec.clampLength(5)).toBe(shortVec);

    const longVec = new Vector2(6, 8); // length 10
    const clamped = longVec.clampLength(5);
    expect(clamped.length()).toBeCloseTo(5);
    expect(clamped.x).toBeCloseTo(3);
    expect(clamped.y).toBeCloseTo(4);
  });

  it('constructs from angle and extracts radians accurately', () => {
    const up = Vector2.fromAngle(-Math.PI / 2, 10);
    expect(up.x).toBeCloseTo(0);
    expect(up.y).toBeCloseTo(-10);
    expect(up.angle()).toBeCloseTo(-Math.PI / 2);
  });

  it('moves towards target without overshooting and interpolates linearly', () => {
    const start = new Vector2(0, 0);
    const goal = new Vector2(10, 0);

    expect(start.moveTowards(goal, 3)).toEqual(new Vector2(3, 0));
    expect(start.moveTowards(goal, 25)).toEqual(goal);
    expect(start.lerp(goal, 0.25)).toEqual(new Vector2(2.5, 0));
  });
});

describe('Angle helpers', () => {
  it('normalizes arbitrary radians into [-PI, PI]', () => {
    expect(normalizeAngle(0)).toBeCloseTo(0);
    expect(normalizeAngle(Math.PI * 2.5)).toBeCloseTo(Math.PI * 0.5);
    expect(normalizeAngle(-Math.PI * 2.5)).toBeCloseTo(-Math.PI * 0.5);
  });

  it('computes shortest signed angular delta across the +/-PI seam', () => {
    const from = Math.PI * 0.9;
    const to = -Math.PI * 0.9;
    // Turning +0.2*PI counter-clockwise crosses PI cleanly instead of going -1.8*PI
    expect(shortestAngleDelta(from, to)).toBeCloseTo(Math.PI * 0.2);
    expect(shortestAngleDelta(to, from)).toBeCloseTo(-Math.PI * 0.2);
  });
});
