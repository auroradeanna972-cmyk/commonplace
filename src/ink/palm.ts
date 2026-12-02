// Palm rejection and pen buttons, kept apart from the DOM so they can be tested.

/** How long after the pen was last seen (hovering or touching) a finger or palm is ignored. */
export const PEN_NEAR_MS = 600;

export type PointerKind = 'pen' | 'touch' | 'mouse';

export interface PalmState {
  penDown: boolean;
  penSeenAt: number; // ms, last pen event (hover counts)
}

/** Whether a touch should be ignored: the pen is down, or was near the screen moments ago. */
export function ignoreTouch(state: PalmState, now: number): boolean {
  return state.penDown || now - state.penSeenAt < PEN_NEAR_MS;
}

/**
 * Whether a pen event comes from the eraser end. Windows reports the Surface Pen's
 * eraser as button 5 / buttons bit 32 (the "eraser button" in Pointer Events).
 */
export function isEraserEnd(button: number, buttons: number): boolean {
  return button === 5 || (buttons & 32) !== 0;
}

/** Whether the barrel (side) button is held: buttons bit 2. */
export function isBarrelButton(buttons: number): boolean {
  return (buttons & 2) !== 0;
}
