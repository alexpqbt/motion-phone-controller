import * as THREE from 'three';
import type { Quat } from '../shared/protocol';

export interface CubeScene {
  setTarget(q: Quat): void;
  setSmoothing(f: number): void;
  render(): void;
}

/** A phone-shaped box (screen = white +Y face, top edge = red −Z face). */
export function createScene(canvas: HTMLCanvasElement): CubeScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1117);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 4.5, 5.5);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  const grid = new THREE.GridHelper(10, 20, 0x30363d, 0x21262d);
  grid.position.y = -1.2;
  scene.add(grid);

  // BoxGeometry material order: +X, −X, +Y, −Y, +Z, −Z.
  const colors = [0x1f6feb, 0x8957e5, 0xffffff, 0x3d444d, 0x3fb950, 0xf85149];
  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.3, 3),
    colors.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 })),
  );
  scene.add(cube);

  const target = new THREE.Quaternion();
  let smoothing = 0.3;

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== w * renderer.getPixelRatio() || canvas.height !== h * renderer.getPixelRatio()) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  };

  return {
    setTarget(q) {
      target.set(q[0], q[1], q[2], q[3]);
    },
    setSmoothing(f) {
      smoothing = Math.min(Math.max(f, 0), 0.99);
    },
    render() {
      resize();
      cube.quaternion.slerp(target, 1 - smoothing);
      renderer.render(scene, camera);
    },
  };
}
