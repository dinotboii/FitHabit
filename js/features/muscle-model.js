// Rotatable 3D anatomy figure with three.js.
// Muscles and bones come from BodyParts3D (assets/anatomy.bin, built by tools/build-anatomy.mjs).
// Every muscle we train is its own mesh tagged with a muscle id from data/muscles.js,
// so it can be hovered, picked and highlighted. (BodyParts3D has no latissimus dorsi or
// rectus abdominis; the build script sculpts those two onto the torso surface.)

import * as THREE from "../vendor/three.module.min.js";

const ANATOMY_URL = new URL("../../assets/anatomy.bin", import.meta.url);

const COLORS = {
  muscle: 0x9c3a4c,
  deco: 0x5c2432,
  bone: 0xb8aa96,
  secondary: 0xd88fb5,
  primary: 0xf3c4e6,
  glow: 0xc48bb6,
};

// Yaw that turns each side of the body toward the camera
const VIEWS = { front: 0, side: -Math.PI / 2, back: Math.PI };

// ---------- Loading ----------

const align = (n) => n + ((4 - (n % 4)) % 4);

async function loadAnatomy() {
  const res = await fetch(ANATOMY_URL);
  if (!res.ok) throw new Error(`Couldn't load the anatomy model (${res.status})`);
  const buf = await res.arrayBuffer();
  const jsonLength = new DataView(buf).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jsonLength)));
  const { min, max } = meta.box;

  let offset = 4 + jsonLength;
  const parts = meta.parts.map((p) => {
    const q = new Uint16Array(buf, offset, p.vertices * 3);
    offset += align(q.byteLength);
    const index = p.wide ? new Uint32Array(buf, offset, p.indices) : new Uint16Array(buf, offset, p.indices);
    offset += align(index.byteLength);

    const pos = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) {
      const k = i % 3;
      pos[i] = min[k] + (q[i] / 65535) * (max[k] - min[k]);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.computeVertexNormals();
    return { ...p, geometry };
  });
  return { box: meta.box, parts };
}

// Soft radial glow for the floor
function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(196, 139, 182, 0.45)");
  grad.addColorStop(1, "rgba(196, 139, 182, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function createMuscleModel(container, { onSelect, onHover } = {}) {
  const anatomy = await loadAnatomy();
  const height = anatomy.box.max[1] - anatomy.box.min[1];
  const middle = height * 0.53;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);

  scene.add(new THREE.HemisphereLight(0xfff4f4, 0x2a1f28, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(1.5, 2.5, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe7b2da, 2.2);
  rim.position.set(-2, 1.5, -2.5);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x8ab4f8, 0.5);
  fill.position.set(-2.5, 0.5, 1.5);
  scene.add(fill);

  // The pivot sits at mid-body height so tilting looks natural
  const pivot = new THREE.Group();
  pivot.position.y = middle;
  scene.add(pivot);
  const figure = new THREE.Group();
  figure.position.y = -middle;
  pivot.add(figure);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 48),
    new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  figure.add(floor);

  // ---------- Meshes ----------

  const decoMat = new THREE.MeshStandardMaterial({ color: COLORS.deco, roughness: 0.6, side: THREE.DoubleSide });
  const boneMat = new THREE.MeshStandardMaterial({ color: COLORS.bone, roughness: 0.75, side: THREE.DoubleSide });
  const materials = new Map(); // muscle id → material (shared by both sides)
  const pickable = [];

  function materialFor(id) {
    if (!materials.has(id)) {
      materials.set(id, new THREE.MeshStandardMaterial({
        color: COLORS.muscle, roughness: 0.5, metalness: 0, emissive: 0x000000, side: THREE.DoubleSide,
      }));
    }
    return materials.get(id);
  }

  function addMuscle(mesh, id) {
    mesh.userData.muscle = id;
    pickable.push(mesh);
    figure.add(mesh);
  }

  for (const part of anatomy.parts) {
    if (part.kind === "muscle") addMuscle(new THREE.Mesh(part.geometry, materialFor(part.id)), part.id);
    else figure.add(new THREE.Mesh(part.geometry, part.kind === "bone" ? boneMat : decoMat));
  }

  // ---------- Highlighting ----------

  let primary = new Set();
  let secondary = new Set();
  let hovered = null;

  function paint() {
    for (const [id, mat] of materials) {
      const isPrimary = primary.has(id);
      const isSecondary = !isPrimary && secondary.has(id);
      mat.color.setHex(isPrimary ? COLORS.primary : isSecondary ? COLORS.secondary : COLORS.muscle);
      mat.emissive.setHex(isPrimary || isSecondary || id === hovered ? COLORS.glow : 0x000000);
      mat.emissiveIntensity = isPrimary ? 0.25 : isSecondary ? 0.12 : 0.3;
    }
  }

  // Height of a muscle in the figure, used to aim the camera when zoomed in
  function muscleHeight(id) {
    scene.updateMatrixWorld();
    const box = new THREE.Box3();
    for (const mesh of pickable) if (mesh.userData.muscle === id) box.expandByObject(mesh);
    return box.isEmpty() ? middle : box.getCenter(new THREE.Vector3()).y;
  }

  // ---------- Camera & interaction ----------

  let yaw = 0.5;
  let pitch = 0.05;
  let targetYaw = null;
  let distance = 3.6;
  let focus = middle;
  let focusTarget = middle;
  let autoSpin = true;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  // The nearest thing under the pointer; bones and filler muscles block what's behind them
  const solid = [...figure.children].filter((o) => o.isMesh && o !== floor);
  function pick(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(solid, false)[0]?.object.userData.muscle || null;
  }

  let drag = null;
  const canvas = renderer.domElement;

  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
    autoSpin = false;
    targetYaw = null;
  });

  canvas.addEventListener("pointermove", (e) => {
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX;
      drag.y = e.clientY;
      yaw += dx * 0.01;
      pitch = Math.max(-0.4, Math.min(0.4, pitch + dy * 0.004));
      return;
    }
    const id = pick(e);
    if (id !== hovered) {
      hovered = id;
      paint();
    }
    canvas.style.cursor = id ? "pointer" : "grab";
    onHover?.(id, e.clientX, e.clientY);
  });

  canvas.addEventListener("pointerup", (e) => {
    if (drag && drag.moved < 6) {
      const id = pick(e);
      if (id) onSelect?.(id);
    }
    drag = null;
  });
  canvas.addEventListener("pointercancel", () => (drag = null));
  canvas.addEventListener("pointerleave", () => {
    hovered = null;
    paint();
    onHover?.(null);
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoom(e.deltaY * 0.002);
  }, { passive: false });

  function zoom(delta) {
    distance = Math.max(1.2, Math.min(4.4, distance + delta));
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function frame() {
    requestAnimationFrame(frame);
    if (!container.offsetParent) return; // view is hidden

    if (autoSpin) yaw += 0.004;
    if (targetYaw !== null) {
      // Turn the short way round
      const diff = Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw));
      yaw += diff * 0.12;
      if (Math.abs(diff) < 0.001) targetYaw = null;
    }
    // The closer the camera, the more it aims at the selected muscle
    const closeness = Math.max(0, Math.min(1, (4.4 - distance) / 2.6));
    focus += (middle + (focusTarget - middle) * closeness - focus) * 0.1;

    pivot.rotation.set(pitch, yaw, 0, "XYZ");
    camera.position.set(0, focus + 0.05, distance);
    camera.lookAt(0, focus, 0);
    renderer.render(scene, camera);
  }
  frame();
  paint();

  return {
    // Highlight muscles; `turnTo` rotates the model to face that side
    highlight(primaryIds, secondaryIds = [], { turnTo } = {}) {
      primary = new Set(primaryIds);
      secondary = new Set(secondaryIds);
      paint();
      if (primaryIds[0]) focusTarget = muscleHeight(primaryIds[0]);
      if (turnTo) {
        autoSpin = false;
        targetYaw = VIEWS[turnTo];
      }
    },
    setView(name, { instant = false } = {}) {
      autoSpin = false;
      targetYaw = VIEWS[name];
      if (instant) yaw = targetYaw;
    },
    zoom,
  };
}
