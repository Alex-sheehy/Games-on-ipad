// Fixed-step update with a requestAnimationFrame render.
export class Loop {
  constructor(update, render, step = 1 / 60) {
    this.update = update;
    this.render = render;
    this.step = step;
    this.running = false;
    this.acc = 0;
    this.last = 0;
    this.frame = this.frame.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.acc = 0;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
  }

  frame(t) {
    if (!this.running) return;
    let dt = (t - this.last) / 1000;
    this.last = t;
    if (dt > 0.25) dt = 0.25;
    if (dt < 0) dt = 0;
    this.acc += dt;
    let n = 0;
    while (this.acc >= this.step && n < 8) {
      this.update(this.step);
      this.acc -= this.step;
      n++;
    }
    if (n === 8) this.acc = 0;
    this.render(dt);
    requestAnimationFrame(this.frame);
  }
}
