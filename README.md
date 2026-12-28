# Node-RED Home Automation

[![CI](https://github.com/avantics-hq/node-red-home-automation/actions/workflows/ci.yml/badge.svg)](https://github.com/avantics-hq/node-red-home-automation/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-GitHub%20Pages-0969da)](https://avantics-hq.github.io/node-red-home-automation/)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/avantics)

**A smart home that behaves, built in Node-RED.** Lights that follow you and the
time of day, blinds that keep the house cool in summer and warm in winter, and a
home cinema that comes on with one request: and none of it ever fights the
person who just pressed a switch.

**[Read the docs and guides →](https://avantics-hq.github.io/node-red-home-automation/)**

Most automations fire a command and hope. These nodes know what they asked for,
check what actually happened, and leave alone what a person chose. Everything runs
on your own Node-RED, over your own MQTT broker: no cloud, no extra service.

## What you can build

- **Rooms that light themselves.** Motion and presence switch the lights; a
  circadian policy warms and dims them through the day, like the sun; wall
  switches and Home Assistant still win, and a light you set stays as you set it.
- **Blinds that keep you comfortable.** The cover comfort policy shades a window
  when the room is hot and the sun is on the glass, opens it to the sun when it's
  cold, and closes it at night. It never closes onto an open window, lets your own
  move stand until the next morning or evening, and spares battery motors.
- **Scenes that tidy up after themselves.** "Exercise mode" or "Bath" from Home
  Assistant: when it ends (by request, a timer, or a plug's power dropping) every
  light goes back to how it was, and motion lighting carries on. A time window
  can run one on a timer: Christmas lights from 16:00 to 01:00, 1 Dec to 6 Jan.
- **A home theatre in one tap.** TV, projector warm-up and cool-down, the motorised
  screen, receiver input and volume, the source and the backlight, brought to an
  activity together and confirmed, not just sent.
- **One wake and bed time for the house,** shared by every room and shown in Home
  Assistant.

## See it in Node-RED

Three of the example flows you can import, running. Each node's status says
what it is doing.

**Room lighting.** Motion in a dark room: occupancy says occupied, the motion
policy switches the light on, the room styles it, and circadian lighting sets
it to the time of day.

![The Room lighting example in the Node-RED editor: motion and light-level injects feed occupancy and the motion policy; the room lighting controller shows "styled · 1 on" and the circadian policy "day · 100% 6500K".](https://avantics-hq.github.io/node-red-home-automation/images/example-room-lighting.png)

**Cover comfort.** A warm room with the sun on a south window, on a June
afternoon: the policy decides to shade (here in its dry run, saying what it
would do).

![The Cover comfort example in the Node-RED editor: temperature and window injects feed the cover comfort policy, whose status reads "dry run · shading: sun on the glass, 25 °C", wired to a cover controller and a Zigbee2MQTT cover.](https://avantics-hq.github.io/node-red-home-automation/images/example-cover-comfort.png)

**Scene.** "Exercise mode" holds the room's lights, and ends by request, a
safety timer, a plug's power dropping, a wall switch or the room going vacant.

![The Scene example in the Node-RED editor: start and end injects, a power plug, a wall switch and a vacancy input feed the "Exercise mode" scene, whose status reads "on · 4h 0m left".](https://avantics-hq.github.io/node-red-home-automation/images/example-scene.png)

## Why it's different

- **It respects people.** A press on a wall switch, a move in Home Assistant, or a
  hand on a blind is treated as yours, and the automation steps back until it makes
  sense to take over again.
- **It checks its work.** Each controller compares what it asked for with what the
  device reports, retries within limits, and says plainly when something didn't
  happen.
- **It survives restarts.** With a
  [file context store](https://avantics-hq.github.io/node-red-home-automation/install.html#context-store),
  nodes pick up where they left off; they never replay stale commands, and
  announce themselves again when the broker comes back.
- **It tells you why.** Every node's status says what it is doing and why, and the
  cover comfort policy publishes its reason to Home Assistant.
- **Home Assistant is your dashboard, not your dependency.** Turn on discovery and
  your rooms, scenes, covers and theatre appear there, with switches you can use.
  The nodes talk to devices directly.

![How the nodes fit together: sensors and wall switches feed room lighting policies, a room sends neutral commands to each light's adapter, cover and theatre controllers drive their devices through adapters, the heating and hot water nodes send neutral requests to the receiver's device node and confirm each from a fresh read-back, alert policies notify through the alerts hub, and everything reaches Zigbee2MQTT, Shelly and WLED devices through your MQTT broker, with Home Assistant as the panel.](https://avantics-hq.github.io/node-red-home-automation/images/architecture.svg)

## Included nodes

Forty-seven nodes in six groups of the Node-RED palette. Each links to its
reference page; each group has an example flow to import.

**Home lighting**

- [room lighting](https://avantics-hq.github.io/node-red-home-automation/node-room-controller.html): owns a room's lights: commands, people's changes, held lights and style.
- [occupancy](https://avantics-hq.github.io/node-red-home-automation/node-occupancy-fusion.html): combines motion and presence into one honest occupied or vacant.
- [motion policy](https://avantics-hq.github.io/node-red-home-automation/node-motion-policy.html): lights on with occupancy and darkness, off when the room empties.
- [switch policy](https://avantics-hq.github.io/node-red-home-automation/node-switch-policy.html): turns wall switches and buttons into on, off, toggle and dimming.
- [circadian policy](https://avantics-hq.github.io/node-red-home-automation/node-circadian-policy.html): brightness and warmth that follow the day, with sleep mode.
- [scene](https://avantics-hq.github.io/node-red-home-automation/node-scene.html): holds lights the way you want them, then hands everything back.

**Home covers**

- [cover](https://avantics-hq.github.io/node-red-home-automation/node-cover-controller.html): moves one blind, curtain or shutter, and confirms it got there.
- [cover group](https://avantics-hq.github.io/node-red-home-automation/node-cover-group.html): moves several covers as one, honestly reporting each.
- [cover comfort](https://avantics-hq.github.io/node-red-home-automation/node-cover-comfort-policy.html): keeps a room cool in summer and warm in winter with its cover.

**Home theatre**

- [theatre activity](https://avantics-hq.github.io/node-red-home-automation/node-theatre-activity-controller.html): brings the whole setup to an activity, such as TV or film.
- [theatre contract](https://avantics-hq.github.io/node-red-home-automation/node-theatre-state-contract.html): activity requests in, retained state and Home Assistant out.
- [display](https://avantics-hq.github.io/node-red-home-automation/node-display-mode-controller.html): TV, projector warm-up and cool-down, and the screen, in step.
- [receiver](https://avantics-hq.github.io/node-red-home-automation/node-avr-controller.html): receiver power, input and bounded volume.
- [source](https://avantics-hq.github.io/node-red-home-automation/node-source-capability-controller.html): knows when the player is really ready.
- [backlighting](https://avantics-hq.github.io/node-red-home-automation/node-backlighting-controller.html): the TV's backlight, confirmed independently.
- [activity lighting](https://avantics-hq.github.io/node-red-home-automation/node-activity-lighting-controller.html): sets the room's lights for the activity, and lets go after.

**Home devices**

- [zigbee2mqtt light](https://avantics-hq.github.io/node-red-home-automation/node-z2m-light.html): a Zigbee light or group.
- [zigbee2mqtt cover](https://avantics-hq.github.io/node-red-home-automation/node-z2m-cover.html): a Zigbee blind or curtain motor.
- [zigbee2mqtt sensor](https://avantics-hq.github.io/node-red-home-automation/node-z2m-sensor.html): a motion, presence or light sensor.
- [zigbee2mqtt button](https://avantics-hq.github.io/node-red-home-automation/node-z2m-button.html): a button or remote's presses.
- [zigbee2mqtt power](https://avantics-hq.github.io/node-red-home-automation/node-z2m-power.html): a plug or meter's power reading.
- [zigbee2mqtt heating](https://avantics-hq.github.io/node-red-home-automation/node-z2m-heating.html): a heating receiver's heating and hot water, read-only, and how often it reports.
- [zigbee2mqtt network health](https://avantics-hq.github.io/node-red-home-automation/node-z2m-network-health.html): every Zigbee device online or not, and its battery, listening only.
- [shelly switch](https://avantics-hq.github.io/node-red-home-automation/node-shelly-switch.html): a Shelly relay as a wall switch or a light.
- [shelly cover](https://avantics-hq.github.io/node-red-home-automation/node-shelly-cover.html): a Shelly cover module.
- [shelly power](https://avantics-hq.github.io/node-red-home-automation/node-shelly-power.html): a Shelly channel's power reading.
- [shelly gen1 temperature](https://avantics-hq.github.io/node-red-home-automation/node-shelly-gen1-temperature.html): a Shelly Gen1 temperature add-on's probe, read-only, as a temperature reading.
- [awair element](https://avantics-hq.github.io/node-red-home-automation/node-awair-element.html): an Awair Element's air quality over its Local API, read-only, as readings.
- [wled](https://avantics-hq.github.io/node-red-home-automation/node-wled.html): a WLED strip as a light.
- [everything presence one](https://avantics-hq.github.io/node-red-home-automation/node-everything-presence-one.html): an Everything Presence One sensor.
- [apollo r pro-1](https://avantics-hq.github.io/node-red-home-automation/node-apollo-r-pro-1.html): an Apollo R PRO-1 sensor.
- [sony bravia](https://avantics-hq.github.io/node-red-home-automation/node-sony-bravia.html): a Sony Bravia TV's power, over its local API.
- [denon avr](https://avantics-hq.github.io/node-red-home-automation/node-denon-avr.html): a Denon or Marantz receiver, over its local protocol.
- [broadlink ir](https://avantics-hq.github.io/node-red-home-automation/node-broadlink-ir.html): a projector's IR power code, from a Broadlink RM4 mini.

**Home alerts**

- [device health policy](https://avantics-hq.github.io/node-red-home-automation/node-device-health-policy.html): alerts for Zigbee devices offline or low on battery.
- [alert hub](https://avantics-hq.github.io/node-red-home-automation/node-alert-hub.html): every alert in one place: told once, repeated until acknowledged, quiet at night.
- [open too long](https://avantics-hq.github.io/node-red-home-automation/node-open-too-long.html): an alert when a door or window stays open too long, or is open at bedtime.
- [appliance finished](https://avantics-hq.github.io/node-red-home-automation/node-appliance-finished.html): an alert when the dishwasher or washing machine has finished, from its plug's power.
- [leak](https://avantics-hq.github.io/node-red-home-automation/node-leak.html): an urgent alert the moment a leak sensor reads wet, until a person clears it.
- [ntfy](https://avantics-hq.github.io/node-red-home-automation/node-ntfy.html): the alert hub's notifications pushed to phones through ntfy.

**Home house**

- [house schedule](https://avantics-hq.github.io/node-red-home-automation/node-house-schedule.html): one wake and bed time for the whole house (a configuration node).
- [house schedule mqtt](https://avantics-hq.github.io/node-red-home-automation/node-house-schedule-mqtt.html): the house schedule in Home Assistant.
- [home location](https://avantics-hq.github.io/node-red-home-automation/node-home-location.html): where the home is, for the sun (a configuration node).
- [time window](https://avantics-hq.github.io/node-red-home-automation/node-time-window.html): on and off at clock times, around sunrise and sunset, or at the house schedule's wake or bed time, on chosen days and dates: Christmas lights, garden lighting, a start at wake time.
- [heating](https://avantics-hq.github.io/node-red-home-automation/node-heating.html): the heating from a heating receiver, read-only, with when it last reported in Home Assistant.
- [hot water](https://avantics-hq.github.io/node-red-home-automation/node-hot-water.html): the hot water from a heating receiver, the same way.
- [request](https://avantics-hq.github.io/node-red-home-automation/node-request.html): one request to a controller, such as every light off, wired to the controllers it asks and checked against them in the editor.
- [routine](https://avantics-hq.github.io/node-red-home-automation/node-routine.html): a named start for a one-off action, such as Good night: it names each run for the request nodes after it, with a Run button and Last run in Home Assistant.
## Works with

[Zigbee2MQTT](https://www.zigbee2mqtt.io) lights, covers, buttons, sensors and
plugs · Shelly switches, covers and power meters · WLED · Everything Presence One
and Apollo R PRO-1 presence sensors · Sony Bravia TVs · Denon receivers ·
Broadlink IR blasters · [Home Assistant](https://www.home-assistant.io) through
MQTT discovery.

## Get started in two minutes

1. In Node-RED 5.0 or newer, on Node.js 22.9 or newer, open **Manage palette → Install** and search for
   `@avantics/node-red-home-automation`. Or, from your Node-RED user directory:

   ```sh
   npm install @avantics/node-red-home-automation
   ```

2. Open **Import → Examples → @avantics/node-red-home-automation** and pick one:
   *Room lighting*, *Presence and motion*, *Wall buttons*, *Scene*,
   *Cover comfort*, *Home theatre activity* and more. Set your MQTT broker's host
   in the example's broker node, then deploy.
3. Follow a guide for the rest:
   [room lighting](https://avantics-hq.github.io/node-red-home-automation/guide-room-lighting.html),
   [covers](https://avantics-hq.github.io/node-red-home-automation/guide-covers.html),
   [home theatre](https://avantics-hq.github.io/node-red-home-automation/home-theatre.html),
   [Home Assistant](https://avantics-hq.github.io/node-red-home-automation/guide-home-assistant.html),
   [history in InfluxDB](https://avantics-hq.github.io/node-red-home-automation/guide-history-influxdb.html).

Every node has a reference page with its messages and settings, and help in the
editor's sidebar. Installing from a release tarball, setting up a file context
store so nodes remember across restarts, and choosing a broker are in the
[install guide](https://avantics-hq.github.io/node-red-home-automation/install.html).

## Upgrading

Coming from 6.x? [Upgrade to 7.0](https://avantics-hq.github.io/node-red-home-automation/upgrade-7.html)
takes you through each change, with what your nodes will say until you've made it.
What each version asks of you is on
[Releases and upgrading](https://avantics-hq.github.io/node-red-home-automation/releases.html),
and every release's notes are in the
[release history](https://avantics-hq.github.io/node-red-home-automation/release-history.html).
The package changes quickly: pin the version you run and read the notes before
updating.

## Support and contributing

Questions, ideas and bug reports are welcome in
[issues](https://github.com/avantics-hq/node-red-home-automation/issues); report
security problems privately, as
[SECURITY.md](https://github.com/avantics-hq/node-red-home-automation/blob/main/SECURITY.md)
describes. Contributions are welcome too: see
[CONTRIBUTING.md](https://github.com/avantics-hq/node-red-home-automation/blob/main/CONTRIBUTING.md)
and the [Code of Conduct](https://github.com/avantics-hq/node-red-home-automation/blob/main/CODE_OF_CONDUCT.md).
If the nodes save you time, you can [support the project on Ko-fi](https://ko-fi.com/avantics).

## Thanks

Built on [Node-RED](https://nodered.org). Circadian lighting was inspired by
[Adaptive Lighting](https://github.com/basnijholt/adaptive-lighting) by basnijholt.
BRAVIA is a trademark of Sony Group Corporation; Node-RED, Home Assistant,
Zigbee2MQTT and the other names here are trademarks of their respective owners.
This project is not affiliated with or endorsed by any of them.

## License

[MIT](https://github.com/avantics-hq/node-red-home-automation/blob/main/LICENSE)
