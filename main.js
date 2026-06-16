import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const sceneEl = document.querySelector("#scene");
const detailsEl = document.querySelector("#details");
const resetButton = document.querySelector("#resetView");
const topViewButton = document.querySelector("#topView");
const spinButton = document.querySelector("#toggleSpin");
const openPlaybackDrawer = document.querySelector("#openPlaybackDrawer");
const closePlaybackDrawer = document.querySelector("#closePlaybackDrawer");
const playbackDrawer = document.querySelector("#playbackDrawer");
const playbackMode = document.querySelector("#playbackMode");
const timbreSelect = document.querySelector("#timbreSelect");
const loopArpeggio = document.querySelector("#loopArpeggio");

const pitchNames = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const enharmonicAugNames = ["C+", "Db+", "D+", "Eb+"];
const noteToPc = new Map(pitchNames.map((name, index) => [name, index]));
const colors = {
  major: 0x4eb4ff,
  minor: 0xff6f9f,
  augmented: 0xffd76a,
  edge: 0xd6e7ea,
  cube: 0x6d8289,
};

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(sceneEl.clientWidth, sceneEl.clientHeight);
sceneEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x101416, 24, 64);

const camera = new THREE.PerspectiveCamera(48, sceneEl.clientWidth / sceneEl.clientHeight, 0.1, 120);
camera.position.set(12, 7.5, 16);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0.2, 0);

scene.add(new THREE.AmbientLight(0xffffff, 1.3));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
keyLight.position.set(6, 12, 8);
scene.add(keyLight);

const root = new THREE.Group();
scene.add(root);

const nodeObjects = [];
const nodeById = new Map();
let selected = null;
let spinning = true;
let audioContext = null;
let arpeggioLoopTimer = null;
let loopingNodeData = null;

const triadNotes = (rootPc, quality) => {
  if (quality === "major") return [rootPc, rootPc + 4, rootPc + 7].map((n) => pitchNames[(n + 12) % 12]);
  if (quality === "minor") return [rootPc, rootPc + 3, rootPc + 7].map((n) => pitchNames[(n + 12) % 12]);
  return [rootPc, rootPc + 4, rootPc + 8].map((n) => pitchNames[(n + 12) % 12]);
};

const getAudioContext = () => {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  audioContext ??= new AudioContextClass();
  return audioContext;
};

const noteToFrequency = (note, octave = 4) => {
  const pc = noteToPc.get(note);
  const midi = (octave + 1) * 12 + pc;
  return 440 * 2 ** ((midi - 69) / 12);
};

const timbres = {
  piano: { wave: "triangle", attack: 0.012, decay: 1.15, filter: 2300, gain: 0.7, detune: 2 },
  guitar: { wave: "sawtooth", attack: 0.006, decay: 0.82, filter: 1350, gain: 0.46, detune: 0 },
  organ: { wave: "sine", attack: 0.035, decay: 1.45, filter: 2600, gain: 0.42, detune: 5 },
  synth: { wave: "square", attack: 0.018, decay: 1.05, filter: 1700, gain: 0.34, detune: 8 },
};

const getTimbre = () => timbres[timbreSelect.value] ?? timbres.piano;

const triggerVoice = (ctx, note, type, startTime, duration, octave) => {
  const timbre = getTimbre();
  const oscillator = ctx.createOscillator();
  const support = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const voiceGain = ctx.createGain();
  const output = ctx.createGain();
  const frequency = noteToFrequency(note, octave);
  const releaseTime = startTime + Math.min(duration, timbre.decay);

  output.gain.setValueAtTime(type === "augmented" ? timbre.gain * 0.78 : timbre.gain, startTime);
  output.connect(ctx.destination);

  oscillator.type = type === "augmented" ? "triangle" : timbre.wave;
  oscillator.frequency.setValueAtTime(frequency, startTime);

  support.type = "sine";
  support.frequency.setValueAtTime(frequency * 2, startTime);
  support.detune.setValueAtTime(timbre.detune, startTime);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(type === "augmented" ? timbre.filter * 1.08 : timbre.filter, startTime);
  filter.Q.setValueAtTime(timbreSelect.value === "guitar" ? 2.2 : 0.75, startTime);

  voiceGain.gain.setValueAtTime(0.0001, startTime);
  voiceGain.gain.exponentialRampToValueAtTime(0.82, startTime + timbre.attack);
  if (timbreSelect.value === "organ") {
    voiceGain.gain.setValueAtTime(0.58, Math.max(startTime + timbre.attack + 0.02, releaseTime - 0.08));
  }
  voiceGain.gain.exponentialRampToValueAtTime(0.0001, releaseTime);

  oscillator.connect(filter);
  support.connect(filter);
  filter.connect(voiceGain);
  voiceGain.connect(output);
  oscillator.start(startTime);
  support.start(startTime);
  oscillator.stop(releaseTime + 0.04);
  support.stop(releaseTime + 0.04);
};

const playChord = async ({ notes, type }) => {
  stopArpeggioLoop();
  const ctx = getAudioContext();
  if (ctx.state === "suspended") await ctx.resume();

  const now = ctx.currentTime;
  notes.forEach((note, index) => {
    triggerVoice(ctx, note, type, now, 1.45, index === 0 ? 3 : 4);
  });
};

const playNote = (ctx, note, type, startTime, duration = 0.72, octave = 4) => {
  triggerVoice(ctx, note, type, startTime, duration, octave);
};

const playArpeggioOnce = async ({ notes, type }) => {
  const ctx = getAudioContext();
  if (ctx.state === "suspended") await ctx.resume();

  const now = ctx.currentTime + 0.02;
  const sequence = [...notes, notes[1], notes[2], notes[1]];
  sequence.forEach((note, index) => {
    playNote(ctx, note, type, now + index * 0.26, 0.62, index === 0 ? 3 : 4);
  });
};

function stopArpeggioLoop() {
  if (arpeggioLoopTimer) {
    clearInterval(arpeggioLoopTimer);
    arpeggioLoopTimer = null;
  }
  loopingNodeData = null;
}

const startArpeggioLoop = async (nodeData) => {
  stopArpeggioLoop();
  loopingNodeData = nodeData;
  await playArpeggioOnce(nodeData);
  arpeggioLoopTimer = setInterval(() => {
    if (loopingNodeData) playArpeggioOnce(loopingNodeData);
  }, 1660);
};

const playSelectedMode = (nodeData) => {
  if (playbackMode.value === "arpeggio") {
    if (loopArpeggio.checked) {
      startArpeggioLoop(nodeData);
    } else {
      stopArpeggioLoop();
      playArpeggioOnce(nodeData);
    }
    return;
  }

  playChord(nodeData);
};

const makeLabel = (text, color = "#eef5f6") => {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  canvas.width = 220 * ratio;
  canvas.height = 74 * ratio;
  ctx.scale(ratio, ratio);
  ctx.font = "700 28px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(16,20,22,0.92)";
  ctx.strokeText(text, 110, 37);
  ctx.fillStyle = color;
  ctx.fillText(text, 110, 37);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(2.0, 0.68, 1);
  return sprite;
};

const materialFor = (type) =>
  new THREE.MeshStandardMaterial({
    color: colors[type],
    roughness: 0.42,
    metalness: type === "augmented" ? 0.28 : 0.08,
    emissive: colors[type],
    emissiveIntensity: type === "augmented" ? 0.2 : 0.08,
  });

const edgeMaterial = (color = colors.edge, opacity = 0.42) =>
  new THREE.LineBasicMaterial({ color, transparent: true, opacity });

const addLine = (from, to, color, opacity, group = root) => {
  const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
  group.add(new THREE.Line(geometry, edgeMaterial(color, opacity)));
};

const addFootprint = (center) => {
  const y = prismBottomY + 0.04;
  const half = cubeSide / 2;
  const points = [
    new THREE.Vector3(center.x - half, y, center.z - half),
    new THREE.Vector3(center.x + half, y, center.z - half),
    new THREE.Vector3(center.x + half, y, center.z + half),
    new THREE.Vector3(center.x - half, y, center.z + half),
    new THREE.Vector3(center.x - half, y, center.z - half),
  ];
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  root.add(
    new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({ color: 0xff4757, transparent: true, opacity: 0.9 }),
    ),
  );
};

const cubeVertex = {
  aTop: new THREE.Vector3(-1.8, 1.8, -1.8),
  maj0: new THREE.Vector3(1.8, 1.8, -1.8),
  min0: new THREE.Vector3(1.8, -1.8, -1.8),
  maj1: new THREE.Vector3(-1.8, -1.8, -1.8),
  min1: new THREE.Vector3(-1.8, 1.8, 1.8),
  maj2: new THREE.Vector3(1.8, 1.8, 1.8),
  aBottom: new THREE.Vector3(1.8, -1.8, 1.8),
  min2: new THREE.Vector3(-1.8, -1.8, 1.8),
};

const cubeEdges = [
  ["aTop", "maj0"],
  ["maj0", "min0"],
  ["min0", "maj1"],
  ["maj1", "aTop"],
  ["min1", "maj2"],
  ["maj2", "aBottom"],
  ["aBottom", "min2"],
  ["min2", "min1"],
  ["aTop", "min1"],
  ["maj0", "maj2"],
  ["min0", "aBottom"],
  ["maj1", "min2"],
];

const cubeScale = 0.78;
const cubeSide = 3.6 * cubeScale;
const step = cubeSide;
const topY = 5.2;
const prismTopY = 11.8;
const prismBottomY = -11.8;
const prismRadius = 19.0;
const prismRotation = -Math.PI / 4;
const cycleCenters = [
  new THREE.Vector3(-step * 1.5, topY, -step * 1.5),
  new THREE.Vector3(-step * 0.5, topY - step, -step * 0.5),
  new THREE.Vector3(step * 0.5, topY - step * 2, step * 0.5),
  new THREE.Vector3(step * 1.5, topY - step * 3, step * 1.5),
];

const layerAugPoints = [];

const addNode = ({ id, label, type, pc, notes, role, position, region }) => {
  if (nodeById.has(id)) return nodeById.get(id);

  const group = new THREE.Group();
  group.position.copy(position);
  group.userData = { id, label, type, pc, notes, role, region };

  const geometry = type === "augmented" ? new THREE.OctahedronGeometry(0.36, 1) : new THREE.SphereGeometry(0.32, 28, 18);
  const mesh = new THREE.Mesh(geometry, materialFor(type));
  group.add(mesh);

  const hitTarget = new THREE.Mesh(
    new THREE.SphereGeometry(0.82, 18, 12),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  hitTarget.userData.isHitTarget = true;
  group.add(hitTarget);

  const labelSprite = makeLabel(label, type === "major" ? "#bfe6ff" : type === "minor" ? "#ffc4d8" : "#ffe9a8");
  labelSprite.position.set(0, 0.72, 0);
  group.add(labelSprite);

  root.add(group);
  nodeObjects.push(mesh);
  nodeObjects.push(hitTarget);
  nodeById.set(id, group);
  return group;
};

const addCube = (cycleIndex) => {
  const center = cycleCenters[cycleIndex];
  const angle = 0;
  const matrix = new THREE.Matrix4().makeRotationY(angle);
  const place = (key) => cubeVertex[key].clone().multiplyScalar(cubeScale).applyMatrix4(matrix).add(center);

  const group = new THREE.Group();
  const rootPcSet = [cycleIndex, cycleIndex + 4, cycleIndex + 8].map((n) => n % 12);
  const nextAug = (cycleIndex + 1) % 4;
  const currentAug = cycleIndex;
  const assignments = [
    { key: "aTop", id: `shared-aug-${cycleIndex}`, label: enharmonicAugNames[currentAug], type: "augmented", pc: currentAug },
    { key: "maj0", type: "major", pc: rootPcSet[0] },
    { key: "min0", type: "minor", pc: rootPcSet[0] },
    { key: "maj1", type: "major", pc: rootPcSet[1] },
    { key: "min1", type: "minor", pc: rootPcSet[1] },
    { key: "maj2", type: "major", pc: rootPcSet[2] },
    { key: "min2", type: "minor", pc: rootPcSet[2] },
    { key: "aBottom", id: `shared-aug-${cycleIndex + 1}`, label: enharmonicAugNames[nextAug], type: "augmented", pc: nextAug },
  ];

  for (const [from, to] of cubeEdges) addLine(place(from), place(to), colors.cube, 0.24, group);
  root.add(group);

  const nodes = new Map();
  for (const item of assignments) {
    const rootName = pitchNames[item.pc];
    const isAug = item.type === "augmented";
    const qualityText = item.type === "major" ? "大三和弦" : item.type === "minor" ? "小三和弦" : "增三和弦";
    const id = item.id ?? `${item.type}-${item.pc}`;
    const label = item.label ?? `${rootName}${item.type === "minor" ? "m" : ""}`;
    const role = isAug
      ? `${label} 是对称的增三枢纽。在这个上下级连版本中，它位于纵向主链上，负责连接相邻的 hexatonic 立方体。`
      : `${label} 是 ${qualityText}，属于第 ${cycleIndex + 1} 层 hexatonic 立方体；沿边移动通常代表一到两个半音单位的声部进行。`;
    const node = addNode({
      id,
      label,
      type: item.type,
      pc: item.pc,
      notes: triadNotes(item.pc, item.type),
      role,
      position: place(item.key),
      region: `Hexatonic cube ${cycleIndex + 1}`,
    });
    nodes.set(item.key, node.position);
  }

  for (const [from, to] of cubeEdges) {
    const typeColor = from.startsWith("a") || to.startsWith("a") ? colors.augmented : colors.edge;
    addLine(nodes.get(from), nodes.get(to), typeColor, from.startsWith("a") || to.startsWith("a") ? 0.5 : 0.34);
  }

  layerAugPoints[cycleIndex] = {
    top: nodes.get("aTop").clone(),
    bottom: nodes.get("aBottom").clone(),
  };
};

for (let i = 0; i < 4; i += 1) addCube(i);
for (const center of cycleCenters) addFootprint(center);

const addTriangularPrismFrame = () => {
  const angles = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6].map((angle) => angle + prismRotation);
  const top = angles.map((angle) => new THREE.Vector3(Math.cos(angle) * prismRadius, prismTopY, Math.sin(angle) * prismRadius));
  const bottom = angles.map((angle) => new THREE.Vector3(Math.cos(angle) * prismRadius, prismBottomY, Math.sin(angle) * prismRadius));
  const material = new THREE.LineBasicMaterial({ color: 0xa9bdc4, transparent: true, opacity: 0.58 });
  const addSegment = (a, b) => {
    const geometry = new THREE.BufferGeometry().setFromPoints([a, b]);
    root.add(new THREE.Line(geometry, material));
  };

  for (let i = 0; i < 3; i += 1) {
    addSegment(top[i], top[(i + 1) % 3]);
    addSegment(bottom[i], bottom[(i + 1) % 3]);
    addSegment(top[i], bottom[i]);
  }

  const floorGeometry = new THREE.BufferGeometry().setFromPoints(bottom);
  floorGeometry.setIndex([0, 1, 2]);
  floorGeometry.computeVertexNormals();
  root.add(
    new THREE.Mesh(
      floorGeometry,
      new THREE.MeshBasicMaterial({
        color: 0x223137,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
};
addTriangularPrismFrame();
root.rotation.y = -0.72;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

const setDetails = (data) => {
  detailsEl.innerHTML = `
    <p class="chord-name">${data.label}</p>
    <p class="chord-notes">${data.notes.join(" - ")}</p>
    <p class="chord-role">${data.role}</p>
  `;
};

const selectNode = (group) => {
  if (selected) selected.scale.setScalar(1);
  selected = group;
  selected.scale.setScalar(1.45);
  setDetails(group.userData);
};

renderer.domElement.addEventListener("pointerdown", (event) => {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(nodeObjects, false)[0];
  if (hit) {
    const node = hit.object.parent;
    window.__cubeDanceLastClick = {
      hit: node.userData.label,
      mode: playbackMode.value,
      loop: loopArpeggio.checked,
      time: new Date().toISOString(),
    };
    selectNode(node);
    playSelectedMode(node.userData);
  } else {
    window.__cubeDanceLastClick = {
      hit: null,
      time: new Date().toISOString(),
    };
  }
});

playbackMode.addEventListener("change", () => {
  if (playbackMode.value !== "arpeggio" || !loopArpeggio.checked) stopArpeggioLoop();
});

loopArpeggio.addEventListener("change", () => {
  if (!loopArpeggio.checked) {
    stopArpeggioLoop();
  } else if (playbackMode.value === "arpeggio" && selected) {
    startArpeggioLoop(selected.userData);
  }
});

timbreSelect.addEventListener("change", () => {
  if (loopArpeggio.checked && playbackMode.value === "arpeggio" && selected) {
    startArpeggioLoop(selected.userData);
  }
});

openPlaybackDrawer.addEventListener("click", () => {
  playbackDrawer.classList.add("open");
  playbackDrawer.setAttribute("aria-hidden", "false");
});

closePlaybackDrawer.addEventListener("click", () => {
  playbackDrawer.classList.remove("open");
  playbackDrawer.setAttribute("aria-hidden", "true");
});

resetButton.addEventListener("click", () => {
  camera.up.set(0, 1, 0);
  camera.position.set(12, 7.5, 16);
  controls.target.set(0, 0.2, 0);
  root.rotation.y = -0.72;
  controls.update();
});

topViewButton.addEventListener("click", () => {
  spinning = false;
  spinButton.textContent = "继续旋转";
  camera.up.set(0, 0, -1);
  camera.position.set(0, 26, 0.001);
  controls.target.set(0, -1, 0);
  root.rotation.y = -Math.PI / 4;
  controls.update();
});

spinButton.addEventListener("click", () => {
  spinning = !spinning;
  spinButton.textContent = spinning ? "暂停旋转" : "继续旋转";
});

const onResize = () => {
  const width = sceneEl.clientWidth;
  const height = sceneEl.clientHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
};

window.addEventListener("resize", onResize);
selectNode(nodeById.get("major-0"));

const animate = () => {
  requestAnimationFrame(animate);
  if (spinning) root.rotation.y += 0.0022;
  controls.update();
  renderer.render(scene, camera);
};

animate();
