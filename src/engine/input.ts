/**
 * Keyboard & mouse input handler for isometric player movement, combat/tool actions, and camera zoom.
 */

export class InputManager {
  private readonly down = new Set<string>();
  private readonly pressedListeners = new Map<string, Array<() => void>>();
  private readonly actionListeners = new Map<string, Array<() => void>>();
  private readonly wheelListeners: Array<(dir: number) => void> = [];
  uiBlocking = false;
  placementMode = false;
  mouseClientX = 0;
  mouseClientY = 0;
  hasMouse = false;
  mouseDown = false;

  constructor(canvas?: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('mousemove', this.onMouseMove);

    if (canvas) {
      canvas.addEventListener('mousedown', this.onMouseDown);
      canvas.addEventListener('contextmenu', this.onContextMenu);
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = (e.target ?? document.activeElement) as HTMLElement | null;
    const isEditing = Boolean(
      target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable),
    );
    if (isEditing) {
      if (e.code === 'Escape') {
        target?.blur();
      }
      return;
    }

    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'Tab' ||
      code === 'F3' ||
      code === 'F5' ||
      code === 'F9'
    ) {
      e.preventDefault();
    }
    if (!this.down.has(code)) {
      const callbacks = this.pressedListeners.get(code);
      if (callbacks) {
        for (const cb of callbacks) cb();
      }
      if (!this.uiBlocking) {
        if (code === 'Space') this.emitAction('dodge');
        if (code === 'KeyE' || code === 'KeyF') this.emitAction('interact');
        if (code === 'KeyQ') this.emitAction('parry');
      }
    }
    this.down.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent): void => {
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
    this.hasMouse = true;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.uiBlocking) return;
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
    this.hasMouse = true;
    if (this.placementMode) {
      if (e.button === 0) this.emitAction('place');
      else if (e.button === 2) this.emitAction('cancel_place');
      return;
    }
    if (e.button === 0) {
      this.mouseDown = true;
      this.emitAction('use');
    } else if (e.button === 2) {
      this.emitAction('parry');
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDown = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.uiBlocking || Math.abs(e.deltaY) < 1) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    for (const cb of this.wheelListeners) cb(dir);
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onBlur = (): void => {
    this.down.clear();
    this.mouseDown = false;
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

  onAction(name: 'use' | 'interact' | 'dodge' | 'parry' | 'place' | 'cancel_place', cb: () => void): void {
    const list = this.actionListeners.get(name) ?? [];
    list.push(cb);
    this.actionListeners.set(name, list);
  }

  onScroll(cb: (dir: number) => void): void {
    this.wheelListeners.push(cb);
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

  getScreenMoveAxis(): { x: number; y: number } {
    if (this.uiBlocking) return { x: 0, y: 0 };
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
    return !this.uiBlocking && (this.isDown('ShiftLeft') || this.isDown('ShiftRight'));
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('mousemove', this.onMouseMove);
  }
}
