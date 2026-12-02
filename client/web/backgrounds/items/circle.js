export function createCircle(colors, opacity, scale) {
  const color = colors.length >= 0 ? colors[0] : '#ac98ed';
  const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  circle.setAttribute("r", scale);
  circle.setAttribute("fill", color);
  circle.setAttribute("opacity", opacity);
  return circle;
}
