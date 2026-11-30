type RoundPhase = 'playing' | 'paused' | 'settling' | 'settled' | 'disposed';

export class RoundController {
  private phase: RoundPhase = 'playing';

  isActive(): boolean {
    return this.phase === 'playing' || this.phase === 'paused';
  }

  isSettled(): boolean {
    return this.phase === 'settled';
  }

  isDisposed(): boolean {
    return this.phase === 'disposed';
  }

  pause(): boolean {
    if (this.phase !== 'playing') return false;
    this.phase = 'paused';
    return true;
  }

  resume(): boolean {
    if (this.phase !== 'paused') return false;
    this.phase = 'playing';
    return true;
  }

  beginSettlement(): boolean {
    if (!this.isActive()) return false;
    this.phase = 'settling';
    return true;
  }

  confirmSettlement(): void {
    if (this.phase !== 'settling') throw new Error('No round settlement is in progress.');
    this.phase = 'settled';
  }

  dispose(): void {
    this.phase = 'disposed';
  }
}
