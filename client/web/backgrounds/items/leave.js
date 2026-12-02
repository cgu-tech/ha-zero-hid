export function createLeave(colors, opacity, scale) {
  const color = colors.length >= 0 ? colors[0] : '#a0522d';
  const leave = document.createElementNS("http://www.w3.org/2000/svg", "g");

  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M0,0 Q-5,10 0,20 Q5,10 0,0 Z");
  path.setAttribute("fill", color);
  path.setAttribute("opacity", opacity);
  path.setAttribute("transform", `scale(${scale})`);

  leave.appendChild(path);
  return leave;
}
