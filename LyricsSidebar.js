export class LyricsSidebar {
  constructor(root, onSeek) {
    this.root = root;
    this.onSeek = onSeek;
    this.toggle = document.getElementById('lyrics-toggle');
    this.title = root.querySelector('[data-lyrics-title]');
    this.meta = root.querySelector('[data-lyrics-meta]');
    this.linesRoot = root.querySelector('[data-lyrics-lines]');
    this.lines = [];
    this.activeIndex = -1;

    this.toggle.addEventListener('click', () => {
      this.toggleCollapsed();
    });
  }

  isCollapsed() {
    return this.root.classList.contains('collapsed');
  }

  collapse() {
    this.root.classList.add('collapsed');
  }

  expand() {
    this.root.classList.remove('collapsed');
  }

  toggleCollapsed(force) {
    if (typeof force === 'boolean') {
      this.root.classList.toggle('collapsed', force);
      return;
    }
    this.root.classList.toggle('collapsed');
  }

  setMeta(meta = 'Track sync ready') {
    if (this.meta) this.meta.textContent = meta;
  }

  setWorld(world, meta = 'Track sync ready') {
    this.title.textContent = world ? world.name : 'Lyrics / Sing Along';
    this.setMeta(meta);
    this.linesRoot.innerHTML = '';
    this.lines = [];
    this.activeIndex = -1;

    const lyrics = world?.lyrics || [];
    lyrics.forEach((line, index) => {
      const button = document.createElement('button');
      const text = document.createElement('span');
      const time = document.createElement('time');
      button.type = 'button';
      button.className = 'lyric-line';
      text.textContent = line.text;
      time.textContent = formatTime(line.time);
      button.append(text, time);
      button.addEventListener('click', () => this.onSeek(line.time));
      this.linesRoot.appendChild(button);
      this.lines.push({ button, line, index });
    });
  }

  update(currentTime) {
    if (!this.lines.length) return;
    let nextIndex = -1;
    for (let i = 0; i < this.lines.length; i++) {
      if (currentTime >= this.lines[i].line.time) {
        nextIndex = i;
      }
    }
    if (nextIndex === this.activeIndex) return;
    this.activeIndex = nextIndex;
    this.lines.forEach(({ button, index }) => {
      button.classList.toggle('active', index === nextIndex);
    });
    const active = this.lines[nextIndex]?.button;
    if (active && !this.isCollapsed()) {
      active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}
