/**
 * Keyboard input handler for isometric player movement & quick camera/debug keys.
 */

export class InputManager {
  private readonly down = new Set<string>();
  private readonly pressedListeners = new Map<string, Array<() => void>>();

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }
    if (!this.down.has(code)) {
      const callbacks = this.pressedListeners.get(code);
      if (callbacks) {
        for (const cb of callbacks) cb();
      }
    }
    this.down.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  private onBlur = (): void => {
    this.down.clear();
  };

  onPress(code: string, cb: () => void): void {
    const list = this.pressedListeners.get(code) ?? [];
    list.push(cb);
    this.pressedListeners.set(code, list);
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

  /**
   * Returns normalized screen-space directional intent (sx in [-1,1], sy in [-1,1]).
   */
  getScreenMoveAxis(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) y -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) y += 1;

    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  isSprinting(): boolean {
    return this.isDown('ShiftLeft') || this.isDown('ShiftRight');
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
