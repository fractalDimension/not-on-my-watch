'use strict';
/* global THREE, TABLE, LIT, GOOD, BAD, CLOTHES, HEIGHT, BONUS, PACE, CALLS, DIAL_REACH, LANDMARKS, CRIMES, CROWDS, edge, cutAtEdge, townMaterial,
   Panel, picture, dot, drawCalls, drawPhone, drawDial, drawSample, drawCage, drawLife,
   createRound, stepRound, hearCall, dropPin, confirmPin, readDial */
// What you see and press during a case: the calls, the phone, the dial, the pin and the result.

const hex = (colour) => `#${colour.toString(16).padStart(6, '0')}`;
const PIN = { high: 0.13, badge: 0.19 }; // metres above the table

// Takes a picture of every place and person that a call may show, with the game's own models.
function takePictures(renderer, cast) {
  const size = 192;
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0xb9d3e6);
  studio.add(new THREE.HemisphereLight(0xf2f6ff, 0x8a8f86, 2.2));
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.7);
  sun.position.set(-2, 4, 3);
  studio.add(sun);
  const lens = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
  edge.radius.value = 1000;
  edge.middle.value.set(0, 0, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  const icons = {};
  const shoot = (name, away, high, aim, aside = 0.35) => {
    lens.position.set(Math.sin(aside) * away, high, Math.cos(aside) * away);
    lens.lookAt(0, aim, 0);
    renderer.render(studio, lens);
    icons[name] = document.createElement('canvas');
    icons[name].width = icons[name].height = size;
    icons[name].getContext('2d').drawImage(renderer.domElement, 0, 0);
  };
  for (const kind of [...Object.keys(LANDMARKS), 'park', 'homes', 'shops', 'flats', 'busStop']) {
    const mesh = new THREE.Mesh(drawSample(kind), townMaterial);
    studio.add(mesh);
    const [away, high, aim] = { tower: [24, 21, 4], church: [24, 21, 4], flats: [23, 20, 3.4], busStop: [12, 10, 1.6], donut: [23, 20, 2.6] }[kind] || [20, 18, 1.4];
    shoot(kind, away, high, aim);
    studio.remove(mesh);
    mesh.geometry.dispose();
  }
  studio.add(cast.group);
  const pose = (crime, person, look) => drawLife(cast, {
    time: 0.35, traffic: { cars: [] }, walkers: [],
    suspects: [{ crime, person, look, shirt: 'none', place: 'park', block: 0, x: 0, z: 0, room: 1, angle: 0, phase: 0 }],
  }, { blocks: [{ x: 0, z: 0 }] }, () => 1, 0);
  for (const crime of Object.keys(CRIMES)) {
    pose(crime, 'man', 8);
    const [away, high, aim, aside] = { gnome: [13, 7, 2.6, 0.3], tuba: [13, 8, 2.6, 0.5], fence: [11, 6, 1.4, 2.6], goose: [11, 6, 1.5, 2], bathing: [9, 6, 1.6, 0.6] }[crime] || [11, 7, 1.4, 0.75];
    shoot(crime, away, high, aim, aside);
  }
  for (const person of ['man', 'woman']) {
    pose('pigeons', person, person === 'man' ? 14 : 29);
    cast.only(['body', 'skirt', 'head', 'short', 'long', 'leg', 'arm']);
    shoot(person, 8, 3.5, 1.6, 0.5);
  }
  studio.remove(cast.group);
  return icons;
}

class Watch {
  // toTable gives the place on the table of a point in town, and toTown the other way round.
  constructor(table, renderer, cast, toTable, toTown, shows) {
    Object.assign(this, { table, toTable, toTown, shows });
    this.icons = takePictures(renderer, cast);
    this.shirts = Object.fromEntries(Object.entries(CLOTHES.bright).map(([name, colour]) => [name, hex(colour)]));
    this.tally = { cases: 0, caught: 0, points: 0 };
    this.round = null;
    this.time = 0;             // since the result
    this.heat = 0;             // where the needle is; it follows the dial a little later

    this.calls = new Panel(1200, 640, 1.5);
    this.phone = new Panel(256, 256, 0.36);
    this.dial = new Panel(512, 300, 0.44);
    this.calls.mesh.position.set(0, 0.72, -TABLE - 0.3);
    this.calls.mesh.rotation.x = -0.2;
    this.phone.mesh.position.set(1.02, 0.62, -TABLE - 0.12);
    this.phone.mesh.rotation.set(-0.2, -0.45, 0, 'YXZ');
    this.dial.mesh.position.set(0, 0.03, TABLE + 0.16);
    this.dial.mesh.rotation.x = -0.95;
    this.boards = [this.calls.mesh, this.phone.mesh, this.dial.mesh];
    table.add(...this.boards);

    // ---- things on the table. They stay as large as they are, however far you zoom in.
    const flat = (color, more) => new THREE.MeshBasicMaterial({ color, ...more });
    this.pin = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, PIN.high, 6).translate(0, PIN.high / 2, 0), flat(0xffffff));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12).translate(0, PIN.high, 0), flat(0xff2d6f));
    const foot = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.02, 24).rotateX(-Math.PI / 2).translate(0, 0.004, 0), flat(0xff2d6f, { depthTest: false }));
    this.badge = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, map: picture(128, 128, (ctx) => {
      dot(ctx, '#ffffff', [64, 64], 62);
      dot(ctx, GOOD, [64, 64], 54);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 15;
      ctx.lineJoin = 'round';
      ctx.stroke(new Path2D('M38 66L57 85L92 46'));
    }) }));
    this.badge.scale.setScalar(0.09);
    this.badge.position.y = PIN.badge;
    this.badge.renderOrder = 8;
    this.pin.add(stick, ball, foot, this.badge);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.07, 16).rotateX(Math.PI), flat(0xffffff));
    this.hover = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.024, 32).rotateX(-Math.PI / 2), flat(0xffffff, { depthTest: false, transparent: true }));
    this.hover.renderOrder = 7;
    table.add(this.pin, this.arrow, this.hover);

    // ---- cut off at the edge of the table, like the town
    const cut = (geometry, color, opacity) => {
      const mesh = new THREE.InstancedMesh(geometry, cutAtEdge(flat(color, { transparent: true, opacity, depthTest: false }), true), 1);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      table.add(mesh);
      return mesh;
    };
    this.circle = cut(new THREE.RingGeometry(DIAL_REACH - 0.3, DIAL_REACH, 64).rotateX(-Math.PI / 2), 0xffffff, 0.75);
    this.line = cut(new THREE.BoxGeometry(0.01, 0.004, 1).translate(0, 0, 0.5), 0xffffff, 0.95);
    this.cage = new THREE.Mesh(drawCage(), townMaterial);
    this.cage.frustumCulled = false;
  }

  open(town, townMesh, found) {
    this.round = createRound(town, found);
    this.time = 0;
    this.heat = 0;
    townMesh.add(this.cage);
  }

  // ---- what a ray points at: the phone, the badge that confirms the pin, someone suspicious, or just the ground
  aim(ray, isInVr) {
    const { round } = this;
    if (isInVr) {
      const hit = new THREE.Raycaster(ray.origin, ray.direction).intersectObject(this.phone.mesh)[0];
      if (hit) return { type: 'phone', point: hit.point };
    }
    if (this.pin.visible && this.badge.visible) {
      const badge = this.badge.getWorldPosition(new THREE.Vector3());
      if (ray.distanceToPoint(badge) < 0.05) return { type: 'badge', point: badge };
    }
    let best = null;
    for (const suspect of round.suspects) {
      if (!this.shows(suspect.x, suspect.z, 2.2)) continue;
      const body = this.table.localToWorld(this.toTable(suspect.x, 1.8, suspect.z));
      const size = this.toTable(1, 0, 0).distanceTo(this.toTable(0, 0, 0));
      const off = ray.distanceToPoint(body);
      if (off < Math.max(1.5 * size, 0.012) && (!best || off < best.off)) best = { type: 'town', off, x: suspect.x, z: suspect.z, point: body, isSuspect: true };
    }
    if (best) return best;
    const ground = this.table.localToWorld(this.toTable(0, HEIGHT.ground, 0)).y;
    const point = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -ground), new THREE.Vector3());
    if (!point) return null;
    const place = this.table.worldToLocal(point.clone());
    if (Math.hypot(place.x, place.z) > TABLE) return null;
    const { x, z } = this.toTown(place);
    return { type: 'town', x, z, point };
  }

  // Returns whether the press did anything. `next` opens another case.
  press(target, next) {
    if (!target) return false;
    if (target.type === 'phone') return this.pressPhone(next);
    if (target.type === 'badge') return this.confirm();
    return dropPin(this.round, target.x, target.z);
  }
  pressPhone(next) {
    if (!this.round.result) return hearCall(this.round);
    if (this.time < 0.6) return false; // so that a hasty second press doesn't skip the result
    next();
    return true;
  }
  confirm() {
    if (!confirmPin(this.round)) return false;
    this.finish();
    return true;
  }
  finish() {
    const { result } = this.round;
    this.tally.cases++;
    this.tally.caught += result.isCaught ? 1 : 0;
    this.tally.points += result.total;
    this.time = 0;
  }

  step(dt) {
    const { round } = this;
    if (round.result) this.time += dt;
    else {
      stepRound(round, dt);
      if (round.result) this.finish();
    }
    this.heat += (readDial(round) - this.heat) * (1 - Math.exp(-dt * 7));
  }

  draw(target, isPlaying) {
    const { round, table } = this;
    const { result, pin, culprit, heard, clock } = round;
    const at = (x, z, high = 0) => this.toTable(x, HEIGHT.ground, z).add(new THREE.Vector3(0, high, 0));
    const isInside = (x, z) => this.shows(x, z, 0.01) > 0;

    this.pin.visible = Boolean(pin) && isInside(pin.x, pin.z);
    this.badge.visible = !result;
    this.badge.scale.setScalar(target && target.type === 'badge' ? 0.115 : 0.09); // it swells when a press would confirm
    if (this.pin.visible) this.pin.position.copy(at(pin.x, pin.z));
    this.circle.visible = Boolean(pin) && !result;
    if (this.circle.visible) {
      const size = this.toTable(1, 0, 0).distanceTo(this.toTable(0, 0, 0));
      this.circle.setMatrixAt(0, new THREE.Matrix4().makeScale(size, 1, size).setPosition(at(pin.x, pin.z, 0.002)));
      this.circle.instanceMatrix.needsUpdate = true;
    }
    this.hover.visible = isPlaying && !result && Boolean(target) && target.type === 'town' && heard > 0;
    if (this.hover.visible) {
      this.hover.position.copy(at(target.x, target.z, 0.003));
      this.hover.scale.setScalar(target.isSuspect ? 1.8 : 1);
      this.hover.material.color.set(target.isSuspect ? LIT : 0xffffff);
    }

    // ---- the result: a line to the culprit, an arrow over them, and a cage if they are caught
    this.line.visible = Boolean(result) && Boolean(pin) && !result.isLate && result.distance > 1;
    if (this.line.visible) {
      const [from, to] = [at(pin.x, pin.z, 0.01), at(culprit.x, culprit.z, 0.01)];
      const grown = Math.min(1, this.time / 0.7);
      this.line.setMatrixAt(0, new THREE.Matrix4().lookAt(to, from, new THREE.Vector3(0, 1, 0)).scale(new THREE.Vector3(1, 1, from.distanceTo(to) * grown)).setPosition(from));
      this.line.instanceMatrix.needsUpdate = true;
    }
    this.arrow.visible = Boolean(result) && this.time > 0.6 && isInside(culprit.x, culprit.z);
    if (this.arrow.visible) {
      this.arrow.position.copy(at(culprit.x, culprit.z, 0.17 + Math.sin(this.time * 5) * 0.012));
      this.arrow.material.color.set(result.isCaught ? GOOD : BAD);
    }
    this.cage.visible = Boolean(result) && result.isCaught && this.time > 0.5;
    if (this.cage.visible) {
      const fall = Math.min(1, (this.time - 0.5) / 0.45);
      this.cage.position.set(culprit.x, HEIGHT.ground + 22 * (1 - fall * fall), culprit.z);
    }

    // ---- the panels
    const share = Math.min(1, Math.ceil(Math.max(0, this.time - 0.6) * 12) / 12); // the points count up
    this.calls.paint(`${round.town.seed} ${heard} ${result ? share : ''}`, (ctx) => drawCalls(ctx, round, { icons: this.icons, shirts: this.shirts, bonuses: BONUS, share, tally: this.tally }));
    const wait = heard === 0 ? PACE.first : heard < CALLS ? PACE.between : PACE.last;
    const left = Math.ceil(Math.max(0, clock) / wait * 60) / 60;
    this.phone.paint(result ? 'done' : `${heard === CALLS} ${left}`, (ctx) => drawPhone(ctx, { isDone: Boolean(result), canCall: heard < CALLS, share: left, isLast: heard === CALLS }));
    const heat = Math.round(this.heat * 60) / 60;
    this.dial.paint(`${Boolean(pin)} ${heat}`, (ctx) => drawDial(ctx, heat, Boolean(pin)));
    table.updateMatrixWorld();
  }
}
