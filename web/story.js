import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
const canvas = document.querySelector('#vault-art');
const poster = document.querySelector('.poster');
const legend = document.querySelector('#legend');
const pose = {
  turn: -0.18,
  spread: 0,
  twist: 0,
  tilt: 0.09,
  scale: 1,
  lock: 0,
};

const door = { angle: 0, spin: 0 };
const toggle = document.querySelector('#vault-toggle');
const choices = document.querySelector('#vault-choices');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

let software = false;
function createVault() {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  const info = context.getExtension('WEBGL_debug_renderer_info');
  software =
    info &&
    /swiftshader|llvmpipe|software/i.test(
      context.getParameter(info.UNMASKED_RENDERER_WEBGL),
    );
  renderer.setPixelRatio(software ? 0.8 : Math.min(devicePixelRatio, 1.75));
  const scene = new THREE.Scene();
  const environment = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(environment, 0.04).texture;
  generator.dispose();
  environment.dispose();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.z = 8.6;
  const body = new THREE.Group();
  const face = new THREE.Group();
  const wheel = new THREE.Group();
  scene.add(body);
  const hinge = new THREE.Group();
  hinge.position.set(-1.65, 0, 0.32);
  face.position.x = 1.65;
  body.add(hinge);
  hinge.add(face);
  face.add(wheel);
  const steel = (color, roughness = 0.28) =>
    new THREE.MeshStandardMaterial({ color, metalness: 0.84, roughness });
  const alloy = steel(0x787d76);
  const edge = steel(0xe4e6ef, 0.18);
  const graphite = steel(0x232622, 0.34);
  const inset = steel(0x0e100c, 0.45);
  const indicator = new THREE.MeshBasicMaterial({ color: 0xd4ff19 });
  const keyLight = new THREE.DirectionalLight(0xf8fff3, 3);
  keyLight.position.set(-3, 5, 4);
  scene.add(keyLight);
  const rim = new THREE.PointLight(0xd4ff19, 55);
  rim.position.set(3, 1, -2);
  scene.add(rim);

  function place(parent, geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function disc(parent, radius, depth, z, material) {
    const geometry = new THREE.CylinderGeometry(radius, radius, depth, 112);
    place(parent, geometry, material, 0, 0, z).rotation.x = Math.PI / 2;
  }
  function ring(parent, radius, tube, z, material) {
    place(
      parent,
      new THREE.TorusGeometry(radius, tube, 16, 128),
      material,
      0,
      0,
      z,
    );
  }
  function radial(parent, count, radius, z, geometry, material) {
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count;
      const piece = place(
        parent,
        geometry,
        material,
        radius * Math.cos(angle),
        radius * Math.sin(angle),
        z,
      );
      piece.rotation.z = angle;
    }
  }
  disc(body, 2, 0.7, -0.32, graphite);
  ring(body, 1.96, 0.055, -0.63, edge);
  ring(body, 1.99, 0.024, -0.42, indicator);
  ring(body, 1.99, 0.02, -0.25, alloy);
  disc(body, 2, 0.12, 0, alloy);
  ring(body, 1.96, 0.055, 0.06, edge);
  disc(body, 1.87, 0.06, 0.08, inset);
  ring(body, 1.76, 0.028, 0.12, indicator);
  radial(
    body,
    24,
    1.91,
    0.11,
    new THREE.CylinderGeometry(0.04, 0.04, 0.05, 6).rotateX(Math.PI / 2),
    graphite,
  );
  radial(
    body,
    12,
    1.59,
    0.1,
    new RoundedBoxGeometry(0.24, 0.2, 0.34, 2, 0.034),
    edge,
  );
  for (const radius of [1.32, 1, 0.7, 0.4]) {
    ring(body, radius, 0.014, 0.135, indicator);
  }
  disc(face, 1.65, 0.26, 0.32, graphite);
  ring(face, 1.63, 0.038, 0.45, edge);
  radial(
    face,
    80,
    1.51,
    0.46,
    new THREE.BoxGeometry(0.09, 0.014, 0.025),
    alloy,
  );
  radial(
    face,
    10,
    1.49,
    0.46,
    new THREE.BoxGeometry(0.15, 0.038, 0.03),
    indicator,
  );
  disc(face, 1.36, 0.04, 0.46, alloy);
  ring(face, 1.34, 0.03, 0.48, edge);
  disc(face, 1.24, 0.035, 0.49, graphite);
  ring(face, 1.16, 0.012, 0.51, inset);
  ring(face, 0.68, 0.012, 0.51, edge);
  disc(face, 0.43, 0.25, 0.6, inset);
  radial(
    wheel,
    6,
    0.65,
    0.77,
    new RoundedBoxGeometry(0.78, 0.115, 0.115, 3, 0.04),
    edge,
  );
  ring(wheel, 1.02, 0.082, 0.77, edge);
  disc(wheel, 0.38, 0.18, 0.81, alloy);
  ring(wheel, 0.35, 0.035, 0.91, edge);
  disc(wheel, 0.29, 0.04, 0.91, inset);
  ring(wheel, 0.18, 0.022, 0.94, indicator);
  place(
    wheel,
    new THREE.BoxGeometry(0.48, 0.038, 0.025),
    indicator,
    0,
    0,
    0.95,
  ).rotation.z = 0.48;

  // A cloud around the outer rim disperses as the vault opens.
  const particles = new THREE.BufferGeometry();
  const positions = [];
  const colors = [];
  for (let i = 0; i < 6200; i++) {
    const angle = (Math.random() - 0.5) * Math.PI * 1.6;
    const radius = 1.98 + Math.pow(Math.random(), 3) * 0.9;
    positions.push(
      Math.cos(angle) * radius,
      Math.sin(angle) * radius,
      -Math.random() * 0.9,
    );
    const tint = Math.random() < 0.12 ? 0xb6dd00 : 0x151711;
    colors.push(...new THREE.Color(tint).toArray());
  }
  particles.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  particles.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const dust = new THREE.Points(
    particles,
    new THREE.PointsMaterial({
      size: 0.018,
      vertexColors: true,
      transparent: true,
      opacity: 0.68,
    }),
  );
  body.add(dust);

  function draw() {
    const opening = door.angle / 1.66;
    body.rotation.set(pose.tilt, pose.turn + opening * 0.37, -0.14);
    body.position.x = opening * 0.48;
    body.scale.setScalar(pose.scale * (1 - opening * 0.25));
    hinge.rotation.y = -door.angle;
    face.position.z = pose.spread - hinge.position.z;
    wheel.position.z = pose.spread * 0.7;
    wheel.rotation.z = pose.twist + door.spin;
    dust.rotation.z = pose.twist;
    dust.scale.setScalar(1 + pose.spread * 0.32);
    dust.material.opacity = 0.68 * (1 - pose.lock);
    indicator.color.setRGB(0.74 - 0.65 * pose.lock, 1, 0.01 + 0.38 * pose.lock);
    renderer.render(scene, camera);
  }
  new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientWidth, false);
    draw();
  }).observe(canvas);
  canvas.addEventListener('webglcontextlost', () => (poster.hidden = false));
  canvas.addEventListener('webglcontextrestored', () => {
    draw();
    poster.hidden = true;
  });
  draw();
  poster.hidden = true;
  return draw;
}

let draw;
try {
  draw = createVault();
} catch {
  poster.hidden = false;
}
const stages = [
  'Treasury vault · 100 test XLM',
  'Admin + upgrader',
  'ML-DSA-65 · 100 test XLM',
];
let animation;
function setOpen(open, instant = false) {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close vault' : 'Open vault');
  choices.hidden = !open;
  cancelAnimationFrame(animation);
  const start = performance.now();
  const initial = { ...door };
  // Use elapsed time so a slow GPU can jump directly to the final pose.
  function update(now) {
    const progress =
      instant || reduced.matches || software
        ? 1
        : Math.min(1, Math.max(0, now - start) / 780);
    const spin = Math.min(progress * 3, 1);
    const swing = Math.max(0, (progress - 0.25) / 0.75);
    door.spin = initial.spin + ((open ? Math.PI : 0) - initial.spin) * spin;
    door.angle =
      initial.angle +
      (((open ? 1.66 : 0) - initial.angle) * (1 - Math.cos(Math.PI * swing))) /
        2;
    if (draw) draw();
    else gsap.set(poster, { rotationY: -26 - door.angle * 36 });
    if (progress < 1) animation = requestAnimationFrame(update);
  }
  update(start);
}

toggle.onclick = () => setOpen(toggle.getAttribute('aria-expanded') !== 'true');
document.querySelector('.hero').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    setOpen(false);
    toggle.focus({ preventScroll: true });
  }
});

const motion = gsap.matchMedia();
motion.add(
  {
    mobile: '(max-width: 740px)',
    desktop: '(min-width: 741px)',
    reduced: '(prefers-reduced-motion: reduce)',
  },
  ({ conditions }) => {
    const { mobile, reduced } = conditions;
    const orbit = document.querySelector('.orbit');
    const move = gsap.timeline({
      scrollTrigger: {
        trigger: '.hero',
        start: 'top top',
        end: 'bottom top',
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate(self) {
          if (
            self.progress > 0.15 &&
            toggle.getAttribute('aria-expanded') === 'true'
          )
            setOpen(false, true);
        },
      },
      defaults: { ease: reduced ? 'steps(1)' : 'power2.inOut', duration: 1 },
    });
    move.to(
      orbit,
      {
        x: () => orbit.parentElement.clientWidth * (mobile ? 0.16 : 0.265),
        y: () => -orbit.parentElement.clientHeight * (mobile ? 0.29 : 0.06),
        scale: () =>
          mobile
            ? 0.57
            : Math.min(
                1.26,
                (orbit.parentElement.clientWidth * 0.54) / orbit.clientWidth,
              ),
      },
      0,
    );
    move.to(legend, { opacity: 1, duration: 0.25 }, 0.75);
    if (reduced) return;
    gsap.to('.scrollmeter', {
      scaleX: 1,
      ease: 'none',
      scrollTrigger: { start: 0, end: 'max', scrub: true },
    });
    const timeline = gsap.timeline({
      scrollTrigger: {
        trigger: '#story',
        start: 'top top',
        endTrigger: '#journey',
        end: 'bottom bottom',
        scrub: software ? true : 0.55,
        invalidateOnRefresh: true,
      },
      onUpdate() {
        const phase = timeline.progress();
        legend.textContent = stages[phase < 0.29 ? 0 : phase < 0.77 ? 1 : 2];
        if (draw) draw();
        else gsap.set(poster, { rotation: phase * 90, scale: pose.scale });
      },
    });
    timeline
      .to(pose, {
        turn: -1.04,
        spread: 1.25,
        tilt: -0.12,
        twist: 1.05,
        scale: 0.78,
        duration: 1,
      })
      .to(pose, {
        turn: 0.22,
        spread: 0,
        tilt: 0.06,
        twist: Math.PI,
        scale: 1,
        lock: 1,
        duration: 1,
      });
    for (const section of document.querySelectorAll('.chapter,.panel')) {
      gsap.from(section, {
        y: 44,
        duration: 0.8,
        ease: 'power3.out',
        scrollTrigger: { trigger: section, start: 'top 94%', once: true },
      });
    }
    return () => {
      legend.textContent = stages[0];
      draw?.();
    };
  },
);
new ResizeObserver(() => ScrollTrigger.refresh()).observe(
  document.querySelector('main'),
);
