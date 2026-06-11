const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class WorldTransition {
  constructor(root) {
    this.root = root;
    this.label = root.querySelector('[data-transition-label]');
    this.busy = false;
  }

  async run(text, onMidpoint) {
    if (this.busy) return false;
    this.busy = true;
    try {
      if (this.label) this.label.textContent = text;
      this.root?.classList.add('active');
      await wait(360);
      if (onMidpoint) await onMidpoint();
      this.root?.classList.add('opening');
      await wait(680);
    } catch (err) {
      console.error('[void] transition midpoint failed:', err);
    } finally {
      this.root?.classList.remove('active', 'opening');
      this.busy = false;
    }
    return true;
  }
}
