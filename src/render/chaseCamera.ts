import * as THREE from 'three';
import { critDampVec } from '../sim/math';

const _view = new THREE.Vector3();
const _back = new THREE.Vector3();
const _up = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _desired = new THREE.Quaternion();

/**
 * Chase camera. Position eases along the boom. Orientation is the supplied
 * upright basis on this frame: mouse yaw and pitch are not lagged, and a
 * previous roll is not carried forward.
 */
export class ChaseRig {
  readonly position = new THREE.Vector3();
  readonly posVel = new THREE.Vector3();
  readonly look = new THREE.Vector3();
  readonly lookVel = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();
  readonly up = new THREE.Vector3(0, 1, 0);
  /** Boom the picture asked for this frame, before the chase eases toward it. */
  readonly desiredBoom = new THREE.Vector3();
  /** Screen up projected off the view, before the backwards rebuild. */
  readonly upBefore = new THREE.Vector3(0, 1, 0);
  /** Screen up after that rebuild. Equal to `upBefore` when the rebuild did not run. */
  readonly upAfter = new THREE.Vector3(0, 1, 0);
  upRebuilt = false;
  private ready = false;

  snap(position: THREE.Vector3, look: THREE.Vector3, up: THREE.Vector3): void {
    this.desiredBoom.copy(position);
    this.position.copy(position);
    this.posVel.set(0, 0, 0);
    this.look.copy(look);
    this.lookVel.set(0, 0, 0);
    this.aimQuaternion(position, look, up, true);
    this.ready = true;
  }

  /**
   * `stiffness` is 0..1 (1 sticks to the boom). `swivel` is the orientation
   * rate in 1/seconds. A half-turn at the default rate finishes in under half
   * a second and is capped so it cannot snap.
   */
  step(
    desiredPos: THREE.Vector3,
    desiredLook: THREE.Vector3,
    cameraUp: THREE.Vector3,
    stiffness: number,
    swivel: number,
    dt: number,
  ): number {
    const stick = THREE.MathUtils.clamp(stiffness, 0, 1);
    const posRate = 10 + stick * 50;
    const turn = Math.max(1, swivel);
    if (!this.ready) {
      this.snap(desiredPos, desiredLook, cameraUp);
      return 0;
    }
    this.desiredBoom.copy(desiredPos);
    critDampVec(this.position, this.posVel, desiredPos, posRate, dt);
    // The view is the requested direction, carried on the eased boom.
    // Easing the look point on its own lets that chord swing through the
    // pole and turn the picture over in one frame.
    _view.copy(desiredLook).sub(desiredPos);
    if (_view.lengthSq() < 1e-10) _view.set(0, 0, -1);
    this.look.copy(this.position).add(_view);
    return this.aimQuaternion(this.position, this.look, cameraUp, false, turn, dt);
  }

  private aimQuaternion(
    position: THREE.Vector3,
    look: THREE.Vector3,
    worldUp: THREE.Vector3,
    _immediate: boolean,
    _omega = 1,
    _dt = 0,
  ): number {
    _view.copy(look).sub(position);
    if (_view.lengthSq() < 1e-10) _view.set(0, 0, -1);
    else _view.normalize();
    _back.copy(_view).negate();
    // Project the supplied up off the view. Carrying the previous up through
    // that skim is what left the picture on its side.
    _up.copy(worldUp).addScaledVector(_view, -worldUp.dot(_view));
    if (_up.lengthSq() < 1e-4) {
      _up.set(0, 1, 0).addScaledVector(_view, -_view.y);
      if (_up.lengthSq() < 1e-6) _up.set(1, 0, 0).addScaledVector(_view, -_view.x);
      if (_up.lengthSq() < 1e-6) _up.set(0, 0, 1);
    }
    _up.normalize();
    this.upBefore.copy(_up);
    this.upRebuilt = false;
    // A projection that comes out backwards is the pole skim. Rebuild from
    // world up instead of flipping the picture 180°.
    if (worldUp.lengthSq() > 1e-8 && _up.dot(worldUp) < 0) {
      this.upRebuilt = true;
      _up.set(0, 1, 0).addScaledVector(_view, -_view.y);
      if (_up.lengthSq() < 1e-6) _up.set(1, 0, 0).addScaledVector(_view, -_view.x);
      if (_up.lengthSq() < 1e-6) _up.set(0, 0, 1);
      else _up.normalize();
    }
    this.upAfter.copy(_up);
    // Local +Z points back at the camera so Three's -Z looks toward `look`.
    _x.crossVectors(_up, _back);
    if (_x.lengthSq() < 1e-8) return 0;
    _x.normalize();
    _y.crossVectors(_back, _x).normalize();
    _basis.makeBasis(_x, _y, _back);
    _desired.setFromRotationMatrix(_basis);
    if (_desired.dot(this.quaternion) < 0) {
      _desired.set(-_desired.x, -_desired.y, -_desired.z, -_desired.w);
    }
    const theta = this.quaternion.angleTo(_desired);
    this.quaternion.copy(_desired);
    this.up.set(0, 1, 0).applyQuaternion(this.quaternion);
    return theta;
  }
}
