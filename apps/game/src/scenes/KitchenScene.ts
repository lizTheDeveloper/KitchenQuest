import Phaser from 'phaser';
import { clampToBounds } from '../util/movement';
import { emitAction } from './bridge';

/** Top left of the 64×64 Pan sprite on the 320×153 backdrop, whose stove top is at x 250–310, y 95. */
const PAN_ON_STOVE = { x: 248, y: 41 };
const SPEED = 90; // world pixels per second
type Dir = 'up' | 'down' | 'left' | 'right';

/** True while the player is typing or an overlay is open: the canvas must not steal those keys. */
function inputBlocked(): boolean {
  const a = document.activeElement;
  if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || a instanceof HTMLSelectElement) return true;
  if (a instanceof HTMLElement && a.isContentEditable) return true;
  if (document.getElementById('overlay-root')?.childElementCount) return true;
  const pan = document.getElementById('pan-panel');
  return !!pan && !pan.hidden;
}

/**
 * The player's kitchen, drawn behind the HTML: the backdrop at integer scale, the player (arrows/WASD),
 * the Pan, and hotspots that send the same actions as the HTML buttons. No text, ever.
 */
export class KitchenScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Image;
  private keys: Record<Dir, Phaser.Input.Keyboard.Key[]> = { up: [], down: [], left: [], right: [] };
  private bounds = { width: 320, height: 180 };

  constructor() {
    super('Kitchen');
  }

  create(data: { reducedMotion?: boolean }): void {
    const bg = this.add.image(0, 0, 'scene.kitchen').setOrigin(0, 0);
    this.bounds = { width: bg.width, height: bg.height };
    this.scale.resize(bg.width, bg.height);
    this.cameras.main.setBounds(0, 0, bg.width, bg.height);

    const { width, height } = this.bounds;
    const hotspot = (x: number, y: number, w: number, h: number, id: string) =>
      this.add.zone(x, y, w, h).setOrigin(0, 0).setInteractive({ useHandCursor: true }).on('pointerdown', () => emitAction(id));
    hotspot(0, 0, 185, 55, 'recipes'); // the shelves
    hotspot(0, 60, 45, 40, 'toolkit'); // the utensil corner, where the knife roll hangs
    hotspot(width - 20, 0, 20, height, 'map'); // the way out

    // The Pan sits on the stove, the one place in this kitchen a pan its size belongs: its base on the hob.
    const pan = this.add.image(PAN_ON_STOVE.x, PAN_ON_STOVE.y, 'char.pan').setOrigin(0, 0);
    pan.setInteractive({ useHandCursor: true }).on('pointerdown', () => emitAction('talk'));
    if (!data.reducedMotion) {
      this.tweens.add({ targets: pan, y: pan.y - 1, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    this.player = this.add.image(Math.round(width * 0.62), height - 32, 'char.player');

    window.__kqScene = 'Kitchen';
    window.__kqPlayer = () => (this.player.active ? { x: this.player.x, y: this.player.y } : null);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (window.__kqScene === 'Kitchen') { window.__kqScene = null; window.__kqPlayer = () => null; }
    });

    const kb = this.input.keyboard;
    if (kb) {
      // Never preventDefault page keys: the HTML owns the keyboard.
      kb.disableGlobalCapture();
      const add = (code: number) => kb.addKey(code, false);
      const K = Phaser.Input.Keyboard.KeyCodes;
      this.keys = {
        up: [add(K.UP), add(K.W)], down: [add(K.DOWN), add(K.S)],
        left: [add(K.LEFT), add(K.A)], right: [add(K.RIGHT), add(K.D)],
      };
    }
  }

  update(_time: number, delta: number): void {
    if (inputBlocked()) return;
    const held = (d: Dir) => (this.keys[d].some((k) => k.isDown) ? 1 : 0);
    const dx = held('right') - held('left');
    const dy = held('down') - held('up');
    if (dx === 0 && dy === 0) return;
    const step = (SPEED * delta) / 1000;
    const next = clampToBounds(
      { x: this.player.x + dx * step, y: this.player.y + dy * step },
      this.bounds,
      this.player.width / 2,
    );
    this.player.setPosition(next.x, next.y);
  }
}
