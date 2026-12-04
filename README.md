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
  light goes back to how it was, and motion lighting carries on.
- **A home theatre in one tap.** TV, projector warm-up and cool-down, the motorised
  screen, receiver input and volume, the source and the backlight, brought to an
  activity together and confirmed, not just sent.
- **One wake and bed time for the house,** shared by every room and shown in Home
  Assistant.

## Why it's different

- **It respects people.** A press on a wall switch, a move in Home Assistant, or a
  hand on a blind is treated as yours, and the automation steps back until it makes
  sense to take over again.
- **It checks its work.** Each controller compares what it asked for with what the
  device reports, retries within limits, and says plainly when something didn't
  happen.
- **It survives restarts.** Nodes pick up where they left off, never replay stale
  commands, and announce themselves again when the broker comes back.
- **It tells you why.** Every node's status says what it is doing and why, and the
  policies publish their reasons to Home Assistant.
- **Home Assistant is your dashboard, not your dependency.** Turn on discovery and
  your rooms, scenes, covers and theatre appear there, with switches you can use.
  The nodes talk to devices directly.

![How the nodes fit together: sensors and wall switches feed room lighting policies, a room sends neutral commands to each light's adapter, cover and theatre controllers drive their devices through adapters, and everything reaches Zigbee2MQTT, Shelly and WLED devices through your MQTT broker, with Home Assistant as the panel.](https://avantics-hq.github.io/node-red-home-automation/images/architecture.svg)

## Works with

[Zigbee2MQTT](https://www.zigbee2mqtt.io) lights, covers, buttons, sensors and
plugs · Shelly switches, covers and power meters · WLED · Everything Presence One
and Apollo R PRO-1 presence sensors · Sony Bravia TVs · Denon receivers ·
Broadlink IR blasters · [Home Assistant](https://www.home-assistant.io) through
MQTT discovery.

## Get started in two minutes

1. In Node-RED (5.0 or newer), open **Manage palette → Install** and search for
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
   [Home Assistant](https://avantics-hq.github.io/node-red-home-automation/guide-home-assistant.html).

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
