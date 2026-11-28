// Draw the same hand-colored cross section across different screen sizes.
export function drawTerrain(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const scale = Math.min(devicePixelRatio || 1, 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx || width === 0 || height === 0) return;
  ctx.scale(scale, scale);

  const light = ctx.createRadialGradient(width * 0.52, height * 0.25, 0, width * 0.52, height * 0.25, width * 0.62);
  light.addColorStop(0, '#333932');
  light.addColorStop(1, '#171e20');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);

  const bands = ['#302f29', '#39332b', '#3b352c', '#45372b', '#4a392d', '#41382f', '#4c3c2e', '#503d31', '#423832', '#4b3d36'];
  const relief = (x, band) => {
    const t = x / width;
    const swell = Math.sin(t * 8.1 + band * .085) * .068 + Math.cos(t * 18.3 + band * .14) * .014;
    const ridge = .22 * Math.exp(-((t - .1) ** 2) / .033) + .16 * Math.exp(-((t - .86) ** 2) / .058);
    return height * (.67 - ridge + swell + band * .041);
  };

  for (let band = 0; band < bands.length; band++) {
    const edge = new Path2D();
    edge.moveTo(0, relief(0, band));
    for (let x = 4; x < width; x += 4) edge.lineTo(x, relief(x, band));
    edge.lineTo(width, relief(width, band));

    const fill = new Path2D(edge);
    fill.lineTo(width, height);
    fill.lineTo(0, height);
    fill.closePath();
    ctx.fillStyle = bands[band];
    ctx.fill(fill);
    ctx.strokeStyle = band % 3 === 0 ? '#b28a6150' : '#cda67b29';
    ctx.stroke(edge);

    for (const fraction of [.29, .64]) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 5) {
        const y = relief(x, band + fraction) + Math.sin(x * .036 + band) * 2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#eacb9110';
      ctx.stroke();
    }
  }

  let randomState = 91234;
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 2 ** 32;
  };
  for (let i = 0; i < width * height / 28; i++) {
    const x = random() * width;
    const y = random() * height;
    ctx.fillStyle = random() < .5 ? '#f4d7a315' : '#100d0c32';
    ctx.fillRect(x, y, random() * 2 + .5, 1);
  }
}
