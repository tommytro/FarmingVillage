/**
 * Keyboard & mouse input handler for isometric player movement, combat/tool actions, and camera zoom.
 */

export class InputManager {
  private readonly down = new Set<string>();
  private readonly pressedListeners = new Map<string, Array<() => void>>();
  private readonly actionListeners = new Map<string, Array<() => void>>();

  constructor(canvas?: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    if (canvas) {
      canvas.addEventListener('mousedown', this.onMouseDown);
      canvas.addEventListener('contextmenu', this.onContextMenu);
    }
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
      if (code === 'Space') this.emitAction('attack');
      if (code === 'KeyE' || code === 'KeyF') this.emitAction('tool');
      if (code === 'KeyQ') this.emitAction('dodge');
    }
    this.down.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.emitAction('attack');
    } else if (e.button === 2) {
      this.emitAction('dodge');
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onBlur = (): void => {
    this.down.clear();
  };

  private emitAction(name: string): void {
    const cbs = this.actionListeners.get(name);
    if (!cbs) return;
    for (const cb of cbs) cb();
  }

  onPress(code: string, cb: () => void): void {
    const list = this.pressedListeners.get(code) ?? [];
    list.push(cb);
    this.pressedListeners.set(code, list);
  }

  onAction(name: 'attack' | 'tool' | 'dodge', cb: () => void): void {
    const list = this.actionListeners.get(name) ?? [];
    list.push(cb);
    this.actionListeners.set(name, list);
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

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
