import { Globals } from '../utils/globals.js';
import { Logger } from '../utils/logger.js';
import { EventManager } from '../utils/event-manager.js';
import { ResourceManager } from '../utils/resource-manager.js';
import { LayoutManager } from '../utils/layout-manager.js';
import { SortedLinkedMap } from '../utils/sorted-linked-map.js';
import { AnimationGroup } from './animation-group.js';
import { AnimationEvent } from './animation-event.js';
import * as items from './items/index.js';

export class AnimatedBackground extends HTMLElement {

  // private properties
  _config;
  _hass;
  _elements = {};
  _logger;
  _eventManager;
  _layoutManager;
  _resourceManager;

  _resizeObserver;
  _screenWidth;
  _screenHeight;
  _startAnimateTimeout;

  constructor() {
    super();

    this._logger = new Logger(this, "animated-background.js");
    this._eventManager = new EventManager(this);
    this._layoutManager = new LayoutManager(this, {});
    this._resourceManager = new ResourceManager(this, import.meta.url);

    this.doCard();
    this.doStyle();
    this.doAttach();
    this.doQueryElements();
    this.doListen();
  }

  getLogger() {
    return this._logger;
  }

  getHass() {
    return this._hass;
  }

  setConfig(config) {
    this._config = config;
    if (this.getLogger().isDebugEnabled()) console.debug(...this.getLogger().debug("set setConfig(config):", config));
    if (this.getLogger().isDebugEnabled()) this.getLogger().doLogOnError(this.doSetConfig.bind(this)); else this.doSetConfig();
  }
  doSetConfig() {
    this.doCheckConfig();
    this.doUpdateConfig();
  }

  set hass(hass) {
    if (this.getLogger().isDebugEnabled()) console.debug(...this.getLogger().debug("set hass(hass):", hass));
    this._hass = hass;
  }

  connectedCallback() {
    if (this.getLogger().isDebugEnabled()) console.debug(...this.getLogger().debug("connectedCallback()"));
    this.doUpdateConfig();
  }

  disconnectedCallback() {
    if (this.getLogger().isDebugEnabled()) console.debug(...this.getLogger().debug("disconnectedCallback()"));
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
    }
    this.doResetLayout();
  }

  adoptedCallback() {
    if (this.getLogger().isDebugEnabled()) console.debug(...this.getLogger().debug("adoptedCallback()"));
  }

  getAnimationEvents() {
    return this._layoutManager.getFromConfigOrDefaultConfig("events");
  }

  getAnimations() {
    return this._layoutManager.getFromConfigOrDefaultConfig("animations");
  }

  getDebounceTrigger() {
    return this._layoutManager.getFromConfigOrDefaultConfig("debounce_trigger");
  }

  getEnable() {
    return this._layoutManager.getFromConfigOrDefaultConfig("enable");
  }

  getGroups() {
    return this._elements.groups;
  }

  // jobs
  doCheckConfig() {
  }

  doCard() {
    // Create SVG background
    this._elements.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this._elements.svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    this._elements.groups = new Set();
    this._elements.zIndexedItems = new SortedLinkedMap();
  }

  doStyle() {
    this._elements.style = document.createElement("style");
    this._elements.style.textContent = `
      :host {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 0;
        display: block;
        overflow: hidden;
      }

      svg {
        width: 100%;
        height: 100%;
        display: block;
        will-change: transform;
      }

      .animated {
        will-change: transform;
      }
    `;
  }

  doAttach() {
    this.attachShadow({ mode: "open" });
    this.shadowRoot.append(this._elements.style, this._elements.svg);
  }

  doQueryElements() {
    // Nothing to do
  }

  doListen() {
    // Observe size changes
    this._resizeObserver = new ResizeObserver(this.onResize.bind(this));
    this._resizeObserver.observe(this);
  }

  doUpdateConfig() {
    if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('doUpdateConfig()'));
    this.doResetLayout();
    this.doUpdateLayout();
  }

  onResize() {
    this.doResizeBackground();
  }

  doResizeBackground() {
    if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('doResizeBackground()'));
    const width = this.offsetWidth;
    const height = this.offsetHeight;
    if (width && height) {

      // Update SVG viewBox
      this._elements.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

      // Store new dimensions for future animations
      this._screenWidth = width;
      this._screenHeight = height;
      return true;
    }
    return false;
  }

  doResetLayout() {
    if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('doResetLayout()'));

    // Reset groups
    this.doResetGroups();

    // Reset items
    this.doResetZIndexedItems();
  }

  doResetGroups() {
    if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('doResetGroups()'));
    const groups = this.getGroups();
    for (const group of groups) {
      this.doResetGroup(group);
    }
    groups.clear();
  }

  doResetGroup(group) {
    if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace(`doResetGroup(group): ${group.getName()} (guid: ${group.getGuid()}, items: ${group.getItems().size})`, group));
    const animations = group.getAnimations();
    const items = group.getItems();

    // Finish all animations now
    for (const animation of animations) {
      animation.finish();
    }

    // Remove old items from DOM
    for (const item of items) {
      item.remove();
    }

    // Reset items and animations arrays
    items.clear();
    animations.clear();
  }

  doResetZIndexedItems() {
    if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('doResetZIndexedItems()'));
    for (const [zIndex, zIndexItems] of this._elements.zIndexedItems) {
      zIndexItems.clear();
    }
  }

  doUpdateLayout() {
    if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('doUpdateLayout()'));

    // Do not attempt to add animations when disabled
    if (!this.getEnable()) return;

    // Retrieve active events from config
    const now = new Date();
    const activeAnimationGroups = new Set();
    for (const [animationEventName, animationEventConfig] of Object.entries(this.getAnimationEvents() || {})) {
      if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace(`doUpdateLayout(): creating event ${animationEventName}...`));
      for (const animationEventTriggerConfig of (animationEventConfig["triggers"] || [])) {
        const animationEvent = new AnimationEvent(animationEventTriggerConfig);

        // Add animated groups only when event active and event enabled
        if (animationEvent.isActiveForDate(now) && animationEvent.getEnable()) {
          for (const animationGroupName of (animationEventConfig["animations"] || [])) {
            activeAnimationGroups.add(animationGroupName);
          }
          break;
        }
      }
    }

    // Create animations groups associated to active events (or all animations groups when no events defined)
    const hasDeclaredEvents = (this.getAnimationEvents() && Object.keys(this.getAnimationEvents()).length > 0);
    for (const [animationName, animationConfig] of Object.entries(this.getAnimations() || {})) {
      if (!hasDeclaredEvents || activeAnimationGroups.has(animationName)) {
        if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace(`doUpdateLayout(): creating group ${animationName}...`));
        const group = this.doCreateGroup(animationName, animationConfig);

        // Add animated group only when group enabled
        if (group.getEnable()) this.getGroups().add(group);
      }
    }

    // Wait for debounce time to expire before creating new fallings
    clearTimeout(this._startAnimateTimeout);
    if (this.getGroups().size > 0) {
      this._startAnimateTimeout = this.addStartAnimateTimeout();
    }
  }
  
  createNamedGroups(groupNames) {
    // Create groups from config
    for (const [animationName, animationConfig] of Object.entries(this.getAnimations() || {})) {

      if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace(`doUpdateLayout(): creating group ${animationName}...`));
      const group = this.doCreateGroup(animationName, animationConfig);
      this.getGroups().add(group);
    }
  }

  addStartAnimateTimeout() {
    return setTimeout(() => {
      // Wait for layout to be ready before creating new fallings
      requestAnimationFrame(this.doCreateAnimateds.bind(this));
    }, this.getDebounceTrigger()); // long-press duration
  }

  doCreateGroup(animationName, animationConfig) {
    return new AnimationGroup(
      {
        name: animationName,
        ...animationConfig
      }
    );
  }

  doCreateAnimateds() {
    if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('doCreateAnimateds()'));

    // Resize viewbox to parent container dimensions (whenever possible)
    if (this.doResizeBackground()) {

      // Create new fallings using current configuration
      this.createAnimateds();
    }
  }

  createAnimateds() {
    this.doResetZIndexedItems();
    for (const group of this.getGroups()) {
      this.doResetGroup(group);
      this.doCreateAnimatedGroup(group);
    }
  }

  doCreateAnimatedGroup(group) {
    for (let i = 0; i < group.getQuantity(); i++) {
      // Retrieve or create zIndexItems set
      const zIndexedItems = this._elements.zIndexedItems;
      const zIndex = group.getZIndex();
      let zIndexItems = zIndexedItems.get(zIndex);
      if (!zIndexItems) {
        zIndexItems = new Set();
        zIndexedItems.set(zIndex, zIndexItems);
      }

      const item = this.createAnimated(group);
      if (!item) continue; // Skip item when invalid

      group.getItems().add(item); // Push new item into its group items
      zIndexItems.add(item); // Push new item into its correlated zIndexItems Set()

      // Look for first item with next zIndex
      const nextZIndex = zIndexedItems.nextKey(zIndex);
      const nextZIndexItems = nextZIndex ? zIndexedItems.get(nextZIndex) : null;
      const nextZIndexItem = nextZIndexItems 
        ? (nextZIndexItems.size > 0 
           ? nextZIndexItems.values().next().value
           : null)
        : null;

      // Insert before first item with next zIndex (so new item will appear behind first item with next zIndex)
      this._elements.svg.insertBefore(item, nextZIndexItem);
      const delay = group.getAnimation().getDelay();
      setTimeout(() => this.animateItem(group, item), this.getBoundRandom(delay[0], delay[1]));
    }
  }

  getBounds() {
    return {
      width: (this._screenWidth || this.offsetWidth),
      height: (this._screenHeight || this.offsetHeight)
    }
  }

  areValidBounds(bounds) {
    return bounds && bounds.width && bounds.height;
  }

  getAnimVal(bounds, rawVal) {
    if (rawVal === "width") return bounds.width;
    if (rawVal === "height") return bounds.height;
    return rawVal;
  }

  generateAnimationValue(bounds, values) {
    if (!values) return null; // Not all values are required for every animation
    return this.getBoundRandom(this.getAnimVal(bounds, values[0]), this.getAnimVal(bounds, values[1]));
  }

  getMinAnimationValue(bounds, values) {
    if (!values) return null; // Not all values are required for every animation
    return this.getAnimVal(bounds, values[0]);
  }

  getMaxAnimationValue(bounds, values) {
    if (!values) return null; // Not all values are required for every animation
    return this.getAnimVal(bounds, values[1]);
  }

  animateItem(group, item) {
    const bounds = this.getBounds();
    if (!this.areValidBounds(bounds)) return; // Invalid bounds dimensions

    const animationConfig = group.getAnimation();

    // Generate random values for each config values ranges
    const xStart = this.generateAnimationValue(bounds, animationConfig.getXStart());
    const yStart = this.generateAnimationValue(bounds, animationConfig.getYStart());
    const xEnd = this.generateAnimationValue(bounds, animationConfig.getXEnd());
    const yEnd = this.generateAnimationValue(bounds, animationConfig.getYEnd());
    const xDrift = this.generateAnimationValue(bounds, animationConfig.getXDrift());
    const yDrift = this.generateAnimationValue(bounds, animationConfig.getYDrift());
    const xDriftMin = this.getMinAnimationValue(bounds, animationConfig.getXDrifts());
    const xDriftMax = this.getMaxAnimationValue(bounds, animationConfig.getXDrifts());
    const yDriftMin = this.getMinAnimationValue(bounds, animationConfig.getYDrifts());
    const yDriftMax = this.getMaxAnimationValue(bounds, animationConfig.getYDrifts());
    const rotateDriftMin = this.getMinAnimationValue(bounds, animationConfig.getRotateDrifts());
    const rotateDriftMax = this.getMaxAnimationValue(bounds, animationConfig.getRotateDrifts());
    const rotateStart = this.generateAnimationValue(bounds, animationConfig.getRotateStart());
    const rotateEnd = this.generateAnimationValue(bounds, animationConfig.getRotateEnd());
    const rotateDrift = this.generateAnimationValue(bounds, animationConfig.getRotateDrift());
    const duration = this.generateAnimationValue(bounds, animationConfig.getDuration());

    // Prepare item animation steps
    let steps;
    if (animationConfig.getName() === 'fall') steps = this.getStepsFall(bounds, xStart, yStart, xDrift, yDrift, rotateStart, rotateDrift);
    if (animationConfig.getName() === 'slide') steps = this.getStepsSlide(bounds, xStart, yStart, xDrift, yDrift);
    if (animationConfig.getName() === 'sway') steps = this.getStepsSway(bounds, xStart, yStart, xDriftMin, xDriftMax, yDriftMin, yDriftMax, rotateDriftMin, rotateDriftMax);
    if (animationConfig.getName() === 'translate-rotate') steps = this.getStepsTranslateAndRotate(xStart, yStart, xEnd, yEnd, rotateStart, rotateEnd);
    if (animationConfig.getName() === 'translate') steps = this.getStepsTranslate(xStart, yStart, xEnd, yEnd);
    if (!steps) return; // Unknown animation type

    // Set item start position
    item.setAttribute("transform", `translate(${xStart}, ${yStart})`);

    // Animate item using prepared animation steps + duration + in/out effect
    const animation = item.animate(steps, { duration: duration, easing: "ease-in-out" });

    // Reference animation
    group.getAnimations().add(animation);

    // Add animation ready/stop listeners
    animation.ready.then(this.onAnimationReady.bind(this, item));  
    animation.addEventListener('finish', this.onAnimationFinish.bind(this, group, item));
  }

  getStepsFall(bounds, xStart, yStart, xDrift, yDrift, rotateStart, rotateDrift) {
    const xEnd = xStart + xDrift;
    const yEnd = bounds.height + yDrift;
    const rotateEnd = rotateStart + rotateDrift;
    return this.getStepsTranslateAndRotate(xStart, yStart, xEnd, yEnd, rotateStart, rotateEnd);
  }

  getStepsSlide(bounds, xStart, yStart, xDrift, yDrift) {
    const xEnd = bounds.width + xDrift;
    const yEnd = yStart + yDrift;
    return this.getStepsTranslate(xStart, yStart, xEnd, yEnd);
  }

  findHypotenuse(a, b) {
    return Math.sqrt(a * a + b * b);
  }

  findMissingLeg(hypotenuse, knownLeg) {
    if (hypotenuse <= knownLeg) {
      throw new Error("Hypotenuse must be greater than the known leg.");
    }
    return Math.sqrt(hypotenuse ** 2 - knownLeg ** 2);
  }

  vectorSize(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  findY2(x1, y1, x2, length) {
    const dx = x2 - x1;
    let dx2 = dx * dx;
    const L2 = length * length;
  
    if (L2 < dx2) {
      if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace(`No real solution: desired length too short for the given x values (should be L2 < dx2, given L2=${L2}, dx2=${dx2}`));
      dx2 = L2 - this.getBoundRandom(L2 / 100, L2);
    }
  
    const dy = Math.sqrt(L2 - dx2);
  
    // Two possible solutions:
    return [
      y1 + dy,
      y1 - dy
    ];
  }

  findX2(x1, y1, y2, length) {
    const dy = y2 - y1;
    let dy2 = dy * dy;
    const L2 = length * length;
  
    if (L2 < dy2) {
      if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace(`No real solution: desired length too short for the given y values (should be L2 < dy2, given L2=${L2}, dy2=${dy2}`));
      dy2 = L2 - this.getBoundRandom(L2 / 100, L2);
    }
  
    const dx = Math.sqrt(L2 - dy2);
  
    // Two possible solutions:
    return [
      x1 + dx,
      x1 - dx
    ];
  }

  getValidSecondCoordinateRange(firstCoordinate, hypotenuse) {
    return {
      min: firstCoordinate - hypotenuse,
      max: firstCoordinate + hypotenuse
    };
  }

  getStepsSway(bounds, xStart, yStart, xDriftMin, xDriftMax, yDriftMin, yDriftMax, rotateDriftMin, rotateDriftMax) {

    // Create sway keyframes with randomness
    const keyframes = [];
    const yEnd = bounds.height + yDriftMin;
    let swings = 0;
    let yCumulated = 0;
    let hypothenuse = 0; // The initial distance to keep between each step to make the animation at constant speed
    let lastX;
    let lastY;
    do {
      let xSway;
      let ySway;
      if (swings === 0) {
        // Initial step used to determine the first distance
        xSway = xStart;
        ySway = yStart;
      } else if (swings === 1) {
        // First non-initial step used to determine the first distance
        xSway = this.getBoundRandom(xDriftMin, xDriftMax);
        ySway = swings * yDriftMin + this.getBoundRandom(0, yDriftMax - yDriftMin);
        hypothenuse = this.vectorSize(xStart, yStart, xSway, ySway);
      } else {
        let mainAxis = Math.random() < 0.5 ? -1 : 1; // Sway main axis direction
        let auxAxis = Math.random() < 0.5 ? -1 : 1; // Sway auxiliar axis direction
        if (mainAxis > 0) {
          const ySwayRange = this.getValidSecondCoordinateRange(lastY, hypothenuse);
          const ySwayMin = swings * yDriftMin;
          const ySwayMax = Math.max(ySwayRange.min, ySwayRange.max);
          ySway = this.getBoundRandom(ySwayMin, ySwayMax);
          const aux = this.findX2(lastX, lastY, ySway, hypothenuse);
          xSway = auxAxis > 0 ? aux[0] : aux[1];
          if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('getStepsSway(...): constrained xSway (auxAxis, aux, xSway, ySway)', auxAxis, aux, xSway, ySway));
        } else {
          const xSwayRange = this.getValidSecondCoordinateRange(lastX, hypothenuse);
          xSway = this.getBoundRandom(xSwayRange.min, xSwayRange.max);
          const aux = this.findY2(lastX, lastY, xSway, hypothenuse);
          ySway = Math.max(aux[0], aux[1]);
          if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace('getStepsSway(...): constrained ySway (auxAxis, aux, xSway, ySway)', auxAxis, aux, xSway, ySway));
        }
      }
      const rotateSway = this.getBoundRandom(rotateDriftMin, rotateDriftMax);
      keyframes.push({ transform: `translate(${xSway}px, ${ySway}px) rotate(${rotateSway}deg)` });
      swings++;
      yCumulated = ySway;
      lastX = xSway;
      lastY = ySway;
    } while (yCumulated < yEnd);

    // Set offsets according to number of swings and swing index
    for (let index = 0; index < swings; index++) {
      const offset = index / (swings - 1);
      keyframes[index]['offset'] = offset;
    }
    
    // Return parameterized sway steps
    return keyframes;
  }

  getStepsTranslateAndRotate(xStart, yStart, xEnd, yEnd, rotateStart, rotateEnd) {
    return [
      { transform: `translate(${xStart}px, ${yStart}px) rotate(${rotateStart}deg)` },
      { transform: `translate(${xEnd}px, ${yEnd}px) rotate(${rotateEnd}deg)` }
    ];
  }

  getStepsTranslate(xStart, yStart, xEnd, yEnd) {
    return [
      { transform: `translate(${xStart}px, ${yStart}px)` },
      { transform: `translate(${xEnd}px, ${yEnd}px)` }
    ];
  }

  onAnimationReady(item) {
    item.style.visibility = 'visible';
  }

  onAnimationFinish(group, item, evt) {
    const animation = evt.target;
    animation.cancel();
    group.getAnimations().delete(animation);
    if (this.getGroups().has(group) && group.getItems().has(item)) {
      if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace(`onAnimationFinish(group, item, evt): restarting animateItem(group, item) for group ${group.getGuid()}...`, group, item, evt));
      this.animateItem(group, item); // loop only if config did not changed
    } else {
      if (this.getLogger().isTraceEnabled()) console.debug(...this.getLogger().trace(`onAnimationFinish(group, item, evt): aborting animateItem(group, item) for group ${group.getGuid()}...`, group, item, evt));
    }
  }

  getBoundRandom(min, max) {
    if (min === max) return min; // optimization when both have same value
    return Math.random() * (max - min) + min;
  }

  getRandomColor(colors) {
    if (!colors || colors.length < 1) return null; // optimization when no value
    if (colors.length === 1) return colors[0]; // optimization when only one value
    return colors[Math.floor(Math.random() * colors.length)];
  }

  ensureArray(value) {
    if (value === undefined) return [];
    if (value === null) return [];
    return Array.isArray(value) ? value : [value];
  }

  isNestedArray(value) {
    return Array.isArray(value) && value.some(Array.isArray);
  }

  flattenArray(value) {
    if (value === undefined) return value;
    if (value === null) return value;
    const arr = Array.isArray(value) ? value : [value];
    return arr.flat(Infinity);
  }

  getInternalRandomColors(colors) {
    const colorsArray = this.ensureArray(colors);
    const colorsResult = [];
    if (this.isNestedArray(colorsArray)) {
      // Nested array with as much as needed colors levels to be randomly picked from
      for (const nestedColors of colorsArray) {
        colorsResult.push(this.getInternalRandomColors(nestedColors));
      }
    } else {
      // Flat array : retrieve random color from this array
      colorsResult.push(this.getRandomColor(colorsArray));
    }
    return colorsResult;
  }

  getRandomColors(colors) {
    const colorsResult = this.getInternalRandomColors(colors);
    return this.flattenArray(colorsResult);
  }

  capitalizeFirst(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : null;
  }

  createItem(name, colors, opacities, scales) {
    const nameParts = name ? name.split('-') : [];
    const functionName = `create${nameParts.map(namePart => this.capitalizeFirst(namePart)).join('')}`;
    return items[functionName]?.(this.getRandomColors(colors), this.getBoundRandom(opacities[0], opacities[1]), this.getBoundRandom(scales[0], scales[1]));
  }

  createAnimated(group) {
    const item = this.createItem(
      group.getShape(),
      group.getColors(),
      group.getOpacities(),
      group.getScales());
    if (!item) return null;
    item.classList.add("animated");
    item.style.visibility = "hidden";
    return item;
  }

  // configuration defaults
  static getStubConfig() {
    return {
      debounce_trigger: 300,
      enable: true,
      events: {},
      animations: {}
    }
  }

}

customElements.define('animated-background', AnimatedBackground);
