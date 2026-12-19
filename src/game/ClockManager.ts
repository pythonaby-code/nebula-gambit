export interface TimeControl {
  id: 'none' | '3+2' | '5+0' | '10+0' | '15+10';
  label: string;
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: TimeControl[] = [
  { id: 'none', label: '∞', initialMs: 0, incrementMs: 0 },
  { id: '3+2', label: '3+2', initialMs: 3 * 60_000, incrementMs: 2_000 },
  { id: '5+0', label: '5+0', initialMs: 5 * 60_000, incrementMs: 0 },
  { id: '10+0', label: '10+0', initialMs: 10 * 60_000, incrementMs: 0 },
  { id: '15+10', label: '15+10', initialMs: 15 * 60_000, incrementMs: 10_000 },
];

export function getTimeControl(id: string): TimeControl {
  return TIME_CONTROLS.find((t) => t.id === id) ?? TIME_CONTROLS[0];
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (clamped < 10_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface ClockCallbacks {
  onTick?: (whiteMs: number, blackMs: number, active: 'w' | 'b' | null) => void;
  onFlag?: (loser: 'w' | 'b') => void;
}

export class ClockManager {
  private whiteMs = 0;
  private blackMs = 0;
  private incrementMs = 0;
  private enabled = false;
  private active: 'w' | 'b' | null = null;
  private lastStamp = 0;
  private timerId: number | null = null;
  private flagged = false;
  private callbacks: ClockCallbacks;

  constructor(callbacks: ClockCallbacks = {}) {
    this.callbacks = callbacks;
  }

  configure(tc: TimeControl): void {
    this.stop();
    this.enabled = tc.initialMs > 0;
    this.whiteMs = tc.initialMs;
    this.blackMs = tc.initialMs;
    this.incrementMs = tc.incrementMs;
    this.active = null;
    this.flagged = false;
    this.callbacks.onTick?.(this.whiteMs, this.blackMs, null);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getTimes(): { whiteMs: number; blackMs: number } {
    this.syncElapsed();
    return { whiteMs: this.whiteMs, blackMs: this.blackMs };
  }

  setTimes(whiteMs: number, blackMs: number, active: 'w' | 'b' | null): void {
    this.whiteMs = Math.max(0, whiteMs);
    this.blackMs = Math.max(0, blackMs);
    this.active = this.enabled ? active : null;
    this.lastStamp = performance.now();
    this.flagged = false;
    if (this.active && this.enabled) {
      this.ensureTimer();
    } else {
      this.clearTimer();
    }
    this.callbacks.onTick?.(this.whiteMs, this.blackMs, this.active);
  }

  startTurn(color: 'w' | 'b'): void {
    if (!this.enabled || this.flagged) return;
    this.syncElapsed();
    this.active = color;
    this.lastStamp = performance.now();
    this.ensureTimer();
    this.callbacks.onTick?.(this.whiteMs, this.blackMs, this.active);
  }

  completeMove(mover: 'w' | 'b', nextActive: 'w' | 'b' | null): void {
    if (!this.enabled || this.flagged) return;
    this.syncElapsed();
    if (this.flagged) return;
    if (mover === 'w') {
      this.whiteMs += this.incrementMs;
    } else {
      this.blackMs += this.incrementMs;
    }
    this.active = nextActive;
    this.lastStamp = performance.now();
    if (nextActive) {
      this.ensureTimer();
    } else {
      this.clearTimer();
    }
    this.callbacks.onTick?.(this.whiteMs, this.blackMs, this.active);
  }

  stop(): void {
    this.syncElapsed();
    this.active = null;
    this.clearTimer();
    this.callbacks.onTick?.(this.whiteMs, this.blackMs, null);
  }

  private ensureTimer(): void {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => {
      if (!this.active || !this.enabled || this.flagged) return;
      this.syncElapsed();
      this.callbacks.onTick?.(this.whiteMs, this.blackMs, this.active);
    }, 100);
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private syncElapsed(): void {
    if (!this.active || !this.enabled || this.flagged) return;
    const now = performance.now();
    const dt = Math.max(0, now - this.lastStamp);
    this.lastStamp = now;
    if (this.active === 'w') {
      this.whiteMs = Math.max(0, this.whiteMs - dt);
      if (this.whiteMs <= 0) {
        this.flagged = true;
        this.active = null;
        this.clearTimer();
        this.callbacks.onFlag?.('w');
      }
    } else {
      this.blackMs = Math.max(0, this.blackMs - dt);
      if (this.blackMs <= 0) {
        this.flagged = true;
        this.active = null;
        this.clearTimer();
        this.callbacks.onFlag?.('b');
      }
    }
  }

  dispose(): void {
    this.clearTimer();
  }
}
