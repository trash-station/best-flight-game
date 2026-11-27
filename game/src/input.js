// Input: keyboard state plus the clicks the title screen needs. Keys are read
// once per frame into a control object the flight model understands.
export function createInput(canvas) {
  const keys = new Set();
  const justPressed = new Set();
  const input = {
    mouseX: 0,
    mouseY: 0,
    clicked: false,
    clickX: 0,
    clickY: 0,
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    const key = e.key.toLowerCase();
    if (!keys.has(key)) justPressed.add(key);
    keys.add(key);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    input.mouseY = ((e.clientY - rect.top) / rect.height) * canvas.height;
  });
  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.clickX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    input.clickY = ((e.clientY - rect.top) / rect.height) * canvas.height;
    input.clicked = true;
  });

  input.controls = function controls() {
    return {
      throttleUp: keys.has('w'),
      throttleDown: keys.has('s'),
      left: keys.has('a') || keys.has('arrowleft'),
      right: keys.has('d') || keys.has('arrowright'),
      pitchUp: keys.has('arrowup'),
      pitchDown: keys.has('arrowdown'),
      brake: keys.has(' '),
    };
  };

  input.pressed = function pressed(...names) {
    return names.some((n) => keys.has(n));
  };

  /** True once for a key tapped since the last frame, even a tap shorter
   *  than one frame — discrete actions (pause, camera, restart) use this. */
  input.wasPressed = function wasPressed(...names) {
    return names.some((n) => justPressed.has(n));
  };

  /** Call once per frame, after the keys have been handled. */
  input.endFrame = function endFrame() {
    justPressed.clear();
  };

  input.consumeClick = function consumeClick() {
    const c = input.clicked;
    input.clicked = false;
    return c ? { x: input.clickX, y: input.clickY } : null;
  };

  return input;
}
