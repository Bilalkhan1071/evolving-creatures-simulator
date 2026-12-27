/**
 * Elementary functions built only from + - * / and floor.
 *
 * IEEE 754 fixes the result of those operations to the last bit, but JavaScript
 * lets each engine approximate Math.sin, Math.exp and friends in its own way. A
 * one-bit difference is enough to send two simulations down different paths, so
 * the simulation uses these instead. See docs/decisions/0002.
 */

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
const HALF_PI = 1.5707963267948966;
const LN2 = 0.6931471805599453;

/** Wraps an angle into [-PI, PI). */
export function wrapAngle(a: number): number {
  if (a >= -PI && a < PI) return a;
  return a - TAU * Math.floor((a + PI) / TAU);
}

/** Sine, accurate to about 1e-9 for the angles the simulation uses. */
export function sin(a: number): number {
  let x = wrapAngle(a);
  // sin(PI - x) = sin(x), so fold into [-PI/2, PI/2] where the series is short.
  if (x > HALF_PI) x = PI - x;
  else if (x < -HALF_PI) x = -PI - x;
  const s = x * x;
  // Taylor series up to x^13, in Horner form.
  return (
    x *
    (1 -
      (s / 6) *
        (1 - (s / 20) * (1 - (s / 42) * (1 - (s / 72) * (1 - (s / 110) * (1 - s / 156))))))
  );
}

export function cos(a: number): number {
  return sin(a + HALF_PI);
}

/** e^x for |x| up to about 700. */
export function exp(x: number): number {
  // Split x = k*ln2 + r with |r| <= ln2/2, so e^x = 2^k * e^r.
  const k = Math.floor(x / LN2 + 0.5);
  const r = x - k * LN2;
  let term = 1;
  let sum = 1;
  for (let i = 1; i <= 13; i++) {
    term *= r / i;
    sum += term;
  }
  // Doubling and halving are exact, so this loop adds no error.
  const factor = k < 0 ? 0.5 : 2;
  for (let i = Math.abs(k); i > 0; i--) sum *= factor;
  return sum;
}

/** Hyperbolic tangent: squashes any number into (-1, 1). */
export function tanh(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return -1;
  const e = exp(2 * x);
  return (e - 1) / (e + 1);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}
