import type { BrickInstance } from "./iframeLayoutTypes";

/**
 * The bricks of a place with the fixed brick of the template. A stored brick
 * of the same type wins; other stored bricks stay untouched.
 */
export function withFixedBrick(bricks: BrickInstance[], fixed: BrickInstance | undefined): BrickInstance[] {
  return !fixed || bricks.some((brick) => brick.type === fixed.type) ? bricks : [...bricks, fixed];
}
