// The example card's devices: two lights, each with a connection sensor
const light = (id, name, state, connected) => ({
  name,
  platform: "demo",
  entities: [
    [`light.${id}`, null, state, { friendly_name: name }],
    [`binary_sensor.${id}_connected`, "connected", connected, { device_class: "connectivity" }],
  ],
});
window.makeHass = (changes) =>
  makeHassFrom({ dev_desk: light("desk", "Desk", "on", "on"), dev_shelf: light("shelf", "Shelf", "off", "off") }, changes);
