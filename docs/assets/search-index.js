// Written by scripts/build-docs.mjs.
window.DOCS_SEARCH = [
 {
  "title": "Introduction",
  "description": "State-aware controllers for Node-RED. Clear wiring, observed results, and manual control that stays yours.",
  "url": "index.html",
  "text": "State-aware controllers for Node-RED. Clear wiring, observed results, and manual control that stays yours."
 },
 {
  "title": "Introduction",
  "section": "Automation that checks the result.",
  "description": "Build lighting, cover and home-theatre flows that know the difference between a command being sent and a devic",
  "url": "index.html#overview",
  "text": "Build lighting, cover and home-theatre flows that know the difference between a command being sent and a device doing what you asked. Each controller tracks the wanted and observed state, preserves a person’s manual changes, and retries only a bounded number of times. Your request Motion, switch or activity → Controller One command owner → Device MQTT or local API Device observations return to the controller. Only fresh evidence confirms the requested result."
 },
 {
  "title": "Introduction",
  "section": "Get the package",
  "description": "In Node-RED, choose Manage palette → Install and search for @avantics/node-red-home-automation , then find the",
  "url": "index.html#install",
  "text": "In Node-RED, choose Manage palette → Install and search for @avantics/node-red-home-automation , then find the nodes in the palette’s six home … categories: home devices, home lighting, home covers, home theatre, home house and home alerts. Install has the requirements, npm and release-file installs, the example flows and the recommended context store."
 },
 {
  "title": "Introduction",
  "section": "Choose what you want to control",
  "description": "01 / LIGHTING Start with one room Combine motion and wall switches without taking control away from whoever is",
  "url": "index.html#choose",
  "text": "01 / LIGHTING Start with one room Combine motion and wall switches without taking control away from whoever is in the room. Follow the room lighting guide → 02 / COVERS Wire a blind or curtain Connect a cover, set a position or preset, and confirm the motor has stopped. Follow the cover guide → 03 / HOME THEATRE Coordinate an activity Bring display, receiver, source and lighting together from one request. Read the theatre documentation → 04 / REFERENCE Look up a node Find its messages, output ports and exact configuration defaults. Explore the cover controller →"
 },
 {
  "title": "Introduction",
  "section": "A few ideas carry through every flow",
  "description": "One command owner Policies ask for an outcome. A controller owns the device commands, so two parts of your flo",
  "url": "index.html#core-ideas",
  "text": "One command owner Policies ask for an outcome. A controller owns the device commands, so two parts of your flow do not fight over the same target. Requests describe the result Send “open”, a position, or a lighting intent. The device path translates the controller’s commands into its protocol. Evidence before completion Sending a command is not success. The controller waits for fresh observations; retries and failure paths have limits. Recovery stays bounded Retries, timers, traces and failure paths remain finite, and a restart re-reads the devices rather than replaying commands. Manual control stays yours A person’s change becomes ownership evidence, not something to correct immediately. The cover guide shows how automatic requests respect it. Home Assistant is the panel, not the device path. It can display state and send requests over MQTT. Controllers command and observe the devices directly, not through Home Assistant."
 },
 {
  "title": "Introduction",
  "section": "Use Home Assistant as the panel",
  "description": "Home Assistant is optional. Nodes you opt in publish their state over MQTT and announce their entities through",
  "url": "index.html#home-assistant",
  "text": "Home Assistant is optional. Nodes you opt in publish their state over MQTT and announce their entities through MQTT discovery, and Home Assistant’s controls come back to the nodes as MQTT requests, carried out like any other request. The nodes still command and observe the devices directly, never through Home Assistant. Choose a Broker on each publishing node: it publishes itself, and announces itself again each time the broker connects. The Home Assistant guide covers topics, entity names, availability and removing entities."
 },
 {
  "title": "Introduction",
  "section": "Follow the project",
  "description": "See what is complete, next and planned on the public roadmap . Run the contract examples to explore the messag",
  "url": "index.html#project",
  "text": "See what is complete, next and planned on the public roadmap . Run the contract examples to explore the messages without a device. Sources: package metadata and the node pages."
 },
 {
  "title": "Install",
  "description": "Add the package to Node-RED from the palette manager, npm or a release tarball, then set up a file context store so the nodes keep their state across deploys and restarts.",
  "url": "install.html",
  "text": "Add the package to Node-RED from the palette manager, npm or a release tarball, then set up a file context store so the nodes keep their state across deploys and restarts."
 },
 {
  "title": "Install",
  "section": "Before you start",
  "description": "The package declares what it needs in its package.json . Check both before you add it. Requirements Needs Vers",
  "url": "install.html#before",
  "text": "The package declares what it needs in its package.json . Check both before you add it. Requirements Needs Version Declared in Node-RED 5.0.0 or newer node-red.version : >=5.0.0 Node.js 22.9 or newer engines.node : >=22.9 , as Node-RED 5’s own The same Node.js as Node-RED 5. The package runs on Node.js 22.9 or newer, as Node-RED 5 does. Releases 6.0.0 to 6.3.0 asked for 24. For the nodes that talk to devices or publish state, you also need an MQTT broker and an MQTT broker config node in Node-RED. Home Assistant is optional: it is a panel that shows state and sends requests, never the path to a device."
 },
 {
  "title": "Install",
  "section": "Add it from the palette manager",
  "description": "Open the palette manager. In the Node-RED editor, choose Manage palette → Install . Search for the package. Se",
  "url": "install.html#palette",
  "text": "Open the palette manager. In the Node-RED editor, choose Manage palette → Install . Search for the package. Search for @avantics/node-red-home-automation and install it. Find the nodes. They appear in the palette in six categories, by kind: home devices , home lighting , home covers , home theatre , home alerts and home house ."
 },
 {
  "title": "Install",
  "section": "Add it with npm",
  "description": "Run this from your Node-RED user directory (usually ~/.node-red ), then restart Node-RED: Terminal · Node-RED ",
  "url": "install.html#npm",
  "text": "Run this from your Node-RED user directory (usually ~/.node-red ), then restart Node-RED: Terminal · Node-RED user directory npm install @avantics/node-red-home-automation To pin a version, name it, then restart Node-RED. Each version is listed on the GitHub releases page . Terminal · pin a version npm install @avantics/node-red-home-automation@<version> Check before updating. This package is under active development. Pin the version you use, read the release notes and check your flows after an update. A major version can require changes to saved flows: its release notes list them."
 },
 {
  "title": "Install",
  "section": "Add it from a release tarball",
  "description": "Each GitHub Release also attaches the package tarball and its SHA-256 checksum. Download both into one folder ",
  "url": "install.html#tarball",
  "text": "Each GitHub Release also attaches the package tarball and its SHA-256 checksum. Download both into one folder and check the tarball there: it prints the tarball’s name and OK . On macOS, use shasum -a 256 -c . Checksum files from releases up to 6.1.0 name it as release/…tgz : put the tarball in a release folder beside the checksum file to check those. Terminal · the folder with both downloads sha256sum -c avantics-node-red-home-automation-<version>.tgz.sha256 Then add it in either way: In the editor, choose Manage palette → Install → Upload module and pick the tarball. From your Node-RED user directory, install the tarball with npm and restart Node-RED. Terminal · Node-RED user directory npm install /path/to/avantics-node-red-home-automation-<version>.tgz"
 },
 {
  "title": "Install",
  "section": "Import an example flow",
  "description": "Add the nodes from the palette’s home categories, then configure the area, device hosts, MQTT topics, source m",
  "url": "install.html#examples",
  "text": "Add the nodes from the palette’s home categories, then configure the area, device hosts, MQTT topics, source mappings and timing limits for your home. To start from a wired flow instead, choose Import → Examples in the editor and pick one of these from the package: Example flows in the package Example What it shows Needs Room lighting Motion and illuminance feed occupancy fusion and the motion policy, a wall switch feeds the switch policy, and a circadian lighting policy styles the room; all send intents to the room lighting controller. A Zigbee2MQTT light on your broker. Injects stand in for the sensors and wall switch. Presence and motion A Zigbee2MQTT motion sensor, an Everything Presence One and an Apollo R PRO-1 feeding occupancy fusion (presence holds) and the motion lighting policy, with no function nodes. A motion or presence sensor on your broker (keep the ones you have). Wall buttons Zigbee2MQTT buttons (SONOFF SNZB-01, IKEA RODRET, Philips Hue tap dial) through the switch policy to a room, one node per button. A Zigbee2MQTT button or remote on your broker (keep the ones you have). House schedule A house schedule shared by two rooms through their circadian lighting policies, with the optional house schedule MQTT node changing its times. Two Zigbee2MQTT lights on your broker, one per room. Shelly switch A wall switch on a Shelly Gen2 relay in detached mode driving a room’s lights through the switch policy, with no function nodes. A Shelly Gen2 or later relay behind a wall switch, on your broker. Cover control A position cover owned by the cover controller, connected to a Zigbee2MQTT cover through the zigbee2mqtt cover adapter. Its one function node pauses motion lighting while the cover moves. A Zigbee2MQTT cover on your broker. Cover pair Two covers moved as one by a cover group, which reports ready only when both confirm. No devices: injects stand in for the curtains’ reports, and Debug nodes show the commands. Shelly cover A Shelly Gen2 device in cover mode, owned by the cover controller, with no function nodes. A Shelly Gen2 or later device in cover mode, on your broker. Christmas lights A time window starting a scene each evening, from 20 minutes after sunset, from 1 Dec to 6 Jan; the scene turns on a WLED tree (at its On preset) and a socket through a room, and as the window closes hands them back, off. A WLED light and a Zigbee2MQTT plug on your broker (keep the ones you have). Save the tree’s look as a WLED preset, and set its id as the wled node’s On preset. Heating receiver A Zigbee2MQTT heating receiver read, never set, into a heating node and a hot water node: their readings, and on the receiver’s status how often it reports. A Zigbee2MQTT heating receiver on your broker. Debug nodes show the readings; set Publish on the two nodes for their Home Assistant entities, and the cylinder probe’s MQTT id for a Shelly Gen1 temperature add-on. Keep a history in InfluxDB A Zigbee2MQTT heating receiver’s readings, every report and its availability, written to InfluxDB 2 with Node-RED’s own function and http request nodes; see Keep a history in InfluxDB . InfluxDB 2 with a bucket and a write token, set in the http request node; the receiver on your broker. Air quality An Awair Element read over its own Local API, each measurement a reading: see the Awair Element node. An Awair Element with its Local API on; set the node’s Host. Network health Every device on a Zigbee2MQTT network, online or not and its battery, as health readings, with a summary on the node’s status, and a device health policy raising alerts for those offline or low on battery, with an open too long policy for a fridge door an appliance finished policy for a dishwasher and a leak policy under the sink, through an alert hub. It only listens. Zigbee2MQTT on your broker, with its availability feature on. An ntfy node sends to your phone once you set its topic; debug nodes show the readings and the active list. Scene One scene holding a room’s lights and pausing motion lighting until it ends by request, by its timer, or by a device’s power staying low (its End below). A Zigbee2MQTT plug that meters power, for its End below (or none: an inject stands in). Debug nodes stand in for your room lighting controller and motion lighting policy. Home theatre equipment The AVR, display, source capability and backlighting controllers, each taking an intent and reporting target state. A Sony Bravia (host and key in the sony bravia node), the screen as a calibrated Shelly cover and a metering Shelly switch (MQTT prefixes in the shelly cover and shelly power nodes), a Broadlink RM4 mini (host and power code in the broadlink ir node), and a WLED strip as the backlight (its device topic in the wled node, Target backlight). The other controllers’ commands go to Debug nodes. Home theatre activity The theatre state contract and activity controller planning each target and collecting every controller’s state, with activity lighting. The display controller’s device nodes, as in Home theatre equipment (sony bravia, shelly cover, shelly power, broadlink ir), and a Zigbee2MQTT light, on your broker or network. Requests come from your broker; an inject sends the activity controller its startup after each deploy. The examples show the real setup, with synthetic names: most need the devices the Needs column names, and where one runs without them, it says what stands in. Every node in them that talks MQTT uses one broker config node, “your MQTT broker”: set its host to your broker’s before you deploy. They have no MQTT in, MQTT out or Status nodes. The files are also in examples/ on GitHub."
 },
 {
  "title": "Install",
  "section": "Set up a file context store",
  "description": "The nodes keep what they are doing in Node-RED’s node context. By default Node-RED keeps context in memory and",
  "url": "install.html#context-store",
  "text": "The nodes keep what they are doing in Node-RED’s node context. By default Node-RED keeps context in memory and deletes a node’s context whenever the node stops: on a full deploy, on a “Modified flows” deploy of its flow (which restarts every node in that flow, changed or not), on a “Modified nodes” deploy of the node itself, and on every restart. Configure the file context store so it survives. In settings.js in your Node-RED user directory, set: settings.js contextStorage: { default: { module: \"localfilesystem\" } }, Then restart Node-RED. The file store writes changes to disk every 30 seconds by default, so a change made just before Node-RED stops can still be lost. Without a context store, after a node is redeployed or Node-RED restarts: A room forgets which lights are held or manual. Every light an activity held, or a person set by hand, is back under the room’s control, so the next style restyles them. Changes made at runtime go back to the node’s settings. For example motion lighting’s enable, vacancy delay and lux cutoff, a circadian policy’s circadian lighting, sleep, and wake and bed times, and the house schedule’s times, set from Home Assistant or a message. The theatre starts its counts again. Its counters and operational SLO samples restart, and the activity controller no longer knows the current activity. It works the activity out again from what the devices show, once the flow sends it the startup, when they show exactly one; otherwise it is unknown, and the devices are left alone, until the next request. Work in progress is not recovered. A motion off-timer that was running, or a theatre device change still being confirmed, is gone. The node starts afresh and goes by what it next observes. Old retained topics are not cleared. A node can’t remember what it published, so after you change an area, base topic, discovery prefix or targets, the old retained topics and Home Assistant entities stay until you remove them yourself."
 },
 {
  "title": "Install",
  "section": "Pick a broker",
  "description": "Every node that talks MQTT has a Broker setting: Node-RED’s own MQTT broker config node, the one MQTT in and o",
  "url": "install.html#mqtt",
  "text": "Every node that talks MQTT has a Broker setting: Node-RED’s own MQTT broker config node, the one MQTT in and out nodes use. Choose a Broker on each node that talks MQTT. The device adapters subscribe to their devices’ topics and publish to them; the publishing nodes publish their state and Home Assistant discovery, and read their set topics. Each does so by itself, so no MQTT in, MQTT out or Status nodes are needed around it. Each time the broker connects, reconnects included, a node runs its startup: it announces itself again, and an adapter reads its device, so nothing sent while the broker was down is missed. A node’s edit dialog offers the first broker in your flows. A device node is an invalid configuration without its Broker. A publishing node set to publish without one keeps doing its job but publishes nothing, and says so. A publishing node set to Don’t publish talks no MQTT and needs no broker. The nodes need no MQTT in, MQTT out or Status nodes around them: one still wired in isn’t acted on, and the node says so in a warning once per deploy and on its status. Set the broker node’s availability messages. Each publishing node sends a retained online each time it connects and offline when it stops. On a full deploy, a restart or a shutdown, Node-RED closes the broker connection at the same moment, so the offline can’t get through. Set the MQTT broker node’s Birth message to online , and its Close message and Will message to offline , all retained, on the same availability topic; with several publishing nodes, the broker can cover one of them. Which broker nodes work. Only Node-RED’s own MQTT broker config node is supported as a node’s Broker , not a third-party broker config node. The nodes use it through the same calls Node-RED’s MQTT in and out nodes make, which aren’t a documented Node-RED API. That is why every change is tested against both Node-RED 5.0.0 and the newest 5.x: if a Node-RED release changes those calls, the supported versions are capped below it until the package catches up. Removing a node’s entities. Deleting a publishing node clears its Home Assistant entities and retained state only when you deploy with “Modified nodes” or “Modified flows”. After a full deploy, delete the device in Home Assistant instead: Settings → Devices & services → Devices, open the device, then Delete. Change the topic root The nodes publish and listen under home/<area>/… . To use another root, for a second Node-RED on the same broker or an existing topic scheme, set it once for the whole Node-RED in settings.js , then restart Node-RED: settings.js homeAutomation: { topicRoot: \"upstairs/home\" }, The root is one or more topic levels, with no + , # or empty level. An unusable value is logged as an error and home is used. Every topic a node names home/<area>/… in these docs then starts with your root instead. Changing it leaves the old retained topics behind, as changing an area does."
 },
 {
  "title": "Install",
  "section": "Configuration and security",
  "description": "The repository contains no home-network addresses, home coordinates or credentials. Device hosts are settings ",
  "url": "install.html#security",
  "text": "The repository contains no home-network addresses, home coordinates or credentials. Device hosts are settings you provide where a node needs them. The sony bravia node stores the TV’s pre-shared key as a Node-RED credential. Keep credentials in Node-RED’s encrypted credential store rather than in flow fields or repository files. The broadlink ir node controls the blaster over the local network, which the Broadlink app allows only while the device isn’t locked: in the app, leave it unlocked. Report a suspected vulnerability privately, using the process in SECURITY.md , not through a public issue."
 },
 {
  "title": "Install",
  "section": "Next",
  "description": "Start with one room. The covers and home theatre guides build on the same pattern: one controller owns each de",
  "url": "install.html#next",
  "text": "Start with one room. The covers and home theatre guides build on the same pattern: one controller owns each device’s commands. Light your first room Combine motion, a wall switch and a circadian policy in one room lighting controller. Follow the room lighting guide → Wire a cover Connect a blind, shutter or curtain and confirm what the motor actually did. Follow the covers guide → For the receiver, display and sources, see Home theatre . Upgrading flows from 6.x: Upgrade to 7.0 ."
 },
 {
  "title": "Light your first room",
  "description": "Wire one room’s lights to the room lighting controller, let motion and wall switches ask it for light, and add a circadian lighting policy for brightness and colour temperature over the day that leave a person’s own change alone.",
  "url": "guide-room-lighting.html",
  "text": "Wire one room’s lights to the room lighting controller, let motion and wall switches ask it for light, and add a circadian lighting policy for brightness and colour temperature over the day that leave a person’s own change alone."
 },
 {
  "title": "Light your first room",
  "section": "Before you wire it",
  "description": "One room lighting controller owns one room’s lights. In the palette it is room lighting under home lighting ; ",
  "url": "guide-room-lighting.html#before",
  "text": "One room lighting controller owns one room’s lights. In the palette it is room lighting under home lighting ; on the canvas it shows as “lighting controller”, or “<area> lighting controller” once you give it an area. It is the only node that sends commands to those lights. The policies in front of it (motion, wall switches, activities) send it requests, called intents , and never command a light themselves. Lights you reach over MQTT. A Zigbee2MQTT light or group, reached through a zigbee2mqtt light node per light, which speaks Zigbee2MQTT’s messages on zigbee2mqtt/<device> and zigbee2mqtt/<device>/set , where <device> is the light’s name in Zigbee2MQTT. The controller itself speaks only neutral commands and readings, so another kind of light can be wired on the neutral light contract . A Shelly Gen2+ relay switching ordinary bulbs is a room light too, through a shelly switch node with a Target (mark it \"onOffOnly\": true ); see Wall switches . An MQTT broker node in Node-RED that reaches the same broker as your lights. Node-RED 5.0.0 or newer and Node.js 22.9 or newer. A file context store (recommended). Without one, a restart or a redeploy makes the room forget which lights a person set, and a motion node counts the room as vacant from then. To add the file context store, set this in settings.js in your Node-RED user directory, then restart Node-RED: settings.js · keep node context on disk contextStorage: { default: { module: \"localfilesystem\" } }, The file store writes changes to disk every 30 seconds by default, so a change made just before Node-RED stops can still be lost. The install guide’s context store setup lists what each node forgets without it. Home Assistant is optional. The room works with no Home Assistant at all. If you use it, it is a view and a control panel: its switches send MQTT messages the controller acts on, and the controller still commands the lights directly. See Home Assistant ."
 },
 {
  "title": "Light your first room",
  "section": "Wire the room",
  "description": "Start from the example: in the Node-RED editor, Import → Examples , then Room lighting . It wires the policies",
  "url": "guide-room-lighting.html#wiring",
  "text": "Start from the example: in the Node-RED editor, Import → Examples , then Room lighting . It wires the policies into the controller, with inject nodes standing in for your sensors. Replace those with your own inputs, and set the host of its broker config node, “your MQTT broker”. Motion and illuminance occupancy → motion policy + Wall switch switch policy → Room lighting controller Intents in · light commands out Controller output 1 → each light’s zigbee2mqtt light node zigbee2mqtt light ⇄ broker Each light’s topics; its readings back to the controller Intents: both policies → controller. Light commands: controller output 1 → each light’s node, which publishes them. Readings: each light’s node → controller. The table below names every connection. Room connections From Connect to Why occupancy fusion output 1 motion policy input Occupancy becomes a lighting intent. Illuminance goes to the motion policy too. motion policy output 1 Controller input Motion ON and OFF intents for the policy’s targets. switch policy output Controller input Wall-switch presses, marked as a person’s. circadian lighting policy output 1 Controller input The style for lights nobody has set otherwise. Without it the room just switches lights on and off. Controller output 1 Every light’s zigbee2mqtt light node Light commands, msg.light ; each node acts only on its own Target. Each zigbee2mqtt light’s output Controller input The light’s readings, and other people’s commands on it. Controller output 2 Activity lighting, if any Each light’s reading with whether a person set it. The motion and switch inputs have their own guides: Motion and occupancy and Wall switches . In the example both policies light the target main ; their target names must match the controller’s. Name the room’s lights. Set Targets JSON on the controller, an id per light (the name the policies use); ids must be unique. Add a zigbee2mqtt light per light. Set its Target to the light’s id and its Friendly name to the light’s (or group’s) name in Zigbee2MQTT; tick Zigbee2MQTT group for a group, and set retain: true under that group in Zigbee2MQTT’s configuration.yaml , so the room has its state after a restart (a group can’t be asked for it). See Zigbee2MQTT light . Wire them both ways. The controller’s light commands output (its first) into every light’s node; each node’s output back into the controller. Pick each light’s Broker. The light’s node subscribes to the light’s state, its /set topic (other people’s commands) and its availability, and publishes the room’s commands, itself. It reads the light each time the broker connects, so the room has a fresh reading after a restart. A light node requires its Broker: without one it is an invalid configuration. To show the room in Home Assistant, give the controller an Area, set Publish , and choose its Broker; the same for the circadian policy. See Home Assistant . Targets JSON · two lights, one only switching [{\"id\": \"main\"}, {\"id\": \"lamp\", \"onOffOnly\": true}] Don’t rewrite the lights’ commands on the way. Each light’s node watches its /set topic to tell the room’s commands from other people’s, so a function that changes them looks like someone else’s change. A bare ON or OFF that arrives within 5 seconds of one of its own commands with that power, before that command has come back, is taken as its own, and the room restyles a light after someone else’s bare ON at most once every 5 seconds. Other rewrites can still be misread. Lights that aren’t Zigbee2MQTT’s. Any flow that answers the room’s msg.light commands with msg.light readings works in place of a zigbee2mqtt light node: see the neutral light contract . A Shelly Gen2+ relay switching ordinary bulbs is a room light too, through a shelly switch node with a Target (mark it \"onOffOnly\": true ); see Wall switches ."
 },
 {
  "title": "Light your first room",
  "section": "What the policies send",
  "description": "The policies send msg.lighting intents. You can send the same from an Inject or Function node to try the room ",
  "url": "guide-room-lighting.html#intents",
  "text": "The policies send msg.lighting intents. You can send the same from an Inject or Function node to try the room before any sensor is wired. Inject → controller · switch the room’s light on msg.lighting = {kind: \"intent\", targets: [\"main\"], state: \"ON\", source: \"motion\"}; return msg; state is \"ON\" , \"OFF\" or \"TOGGLE\" ; without targets , the intent applies to every light. When the light is in-control and the room has a style (from a circadian lighting policy), an ON intent without values gets that style, with the Turn-on transition seconds . Otherwise it sends a bare ON. To ask for a particular level, add values in the package’s own units: Function → controller · a set level msg.lighting = { kind: \"intent\", targets: [\"main\"], state: \"ON\", values: {brightnessPct: 40, colorTempKelvin: 3000} }; return msg; brightnessPct is 0–100 and colorTempKelvin is in kelvin; each light’s adapter converts them for the light (a zigbee2mqtt light, to its 1–254 brightness and mireds). brightnessPct: 0 is the dimmest the light goes, not off: send state: \"OFF\" to switch it off. A value the light contract doesn’t name, such as an effect or Zigbee2MQTT’s own brightness , color_temp or transition , is left out, with a warning once per deploy; the rest of the intent is acted on. An intent’s values alone don’t make the light manual ; add manual: true for a person’s change, described next. Values alone don’t count as a person’s change. Your flow decides who a request is from; the controller doesn’t guess. When a request comes from a person, for example a dashboard slider, set person: true (or manual: true ) on the intent. The controller then records that a person set the light, and motion’s vacancy OFF leaves it on when the person set it after the room went vacant (see Leave a person’s change alone ). Function → controller · a dashboard slider, from a person msg.lighting = { kind: \"intent\", targets: [\"main\"], state: \"ON\", values: {brightnessPct: msg.payload}, person: true }; return msg;"
 },
 {
  "title": "Light your first room",
  "section": "Circadian brightness and colour",
  "description": "Circadian styling is its own node, the circadian lighting policy ( home-lighting-circadian-policy ). Wire its ",
  "url": "guide-room-lighting.html#circadian",
  "text": "Circadian styling is its own node, the circadian lighting policy ( home-lighting-circadian-policy ). Wire its first output into the room controller, as the example does; one policy can style several rooms, or each area can have its own. Its levels follow its Wake time and Bed time (24-hour HH:MM , default 07:00 and 23:00): they rise to the daytime level over the hour after waking; they stay at the daytime brightness and colour through the day; they wind down to the sleep settings over the three hours before bed, and stay there until you wake. A bed time after midnight, or a wake time later than the bed time, works. Times are the Node-RED host’s local time; Docker containers default to UTC, so set the container’s TZ if the host should follow a local timezone. The policy sends the room a style once the flows start, every Restyle interval , and at once when circadian lighting, sleep or the times change. The room restyles lights that are on and under its control, over the Restyle transition , and skips a light that already reports that style. A style is never a request to change a light: it doesn’t switch lights on or off, and it never reaches a light a person set or an activity holds. If the policy stops, rooms stop styling within three intervals. Inject → circadian lighting policy · switch circadian lighting or sleep msg.lighting = {kind: \"circadian\", enabled: false}; // or: msg.lighting = {kind: \"sleep\", enabled: true}; return msg; enabled is true or false ; anything else is refused with a warning. Sleep mode holds the lights at the sleep settings, whatever the time. To share one wake and bed time across rooms, choose a house schedule as the policy’s Schedule ; see House schedule . A light that only switches on and off can be marked \"onOffOnly\": true in Targets JSON: it is never sent brightness, colour or a transition, and styles skip it."
 },
 {
  "title": "Light your first room",
  "section": "Leave a person’s change alone",
  "description": "Each light has one control state, and a style only touches lights that are in-control : Control states State M",
  "url": "guide-room-lighting.html#manual",
  "text": "Each light has one control state, and a style only touches lights that are in-control : Control states State Means Back to in-control when in-control The room styles the light with the style it is sent. The default. — manual A person changed the light: an intent with manual: true , or someone else’s command on it with values, as its node reports it. An intent’s values alone don’t make a light manual. It is switched off, or circadian lighting is switched on. overridden Another owner, such as an activity or a scene, holds the light. Its last owner releases it (it goes back to what it was before the first), or a person switches it off. A held light ignores motion ON and OFF and owner-less values; it changes only for an intent with an owner , a person ( manual: true , person: true , an external command, or a change seen at the light), or a release. The switch policy marks its presses with person: true , so a wall switch always reaches the light. A dashboard acting for a person should set one of these too. The controller also keeps a light a person set after the room went vacant: motion’s OFF doesn’t switch it straight off. Here “a person” means an intent with manual: true or person: true (the switch policy sends person: true with every press), or someone else’s command on the light, as its adapter reports it. An intent that only carries values neither makes the light manual nor protects it from motion’s OFF; a flow acting for a person should set manual: true or person: true . Function → controller · hold lights for an activity, then release them msg.lighting = { kind: \"intent\", targets: [\"main\"], state: \"ON\", source: \"activity\", owner: \"film\", values: {brightnessPct: 25, colorTempKelvin: 2500}, preserveManual: true }; // later: // msg.lighting = {kind: \"release\", targets: [\"main\"], owner: \"film\"}; return msg; With preserveManual: true , lights a person set are skipped. An owner holds a light on or off: an owner’s OFF keeps it off, so motion can’t switch it back on. Owners stack: a newer owner goes on top, and releasing it hands the light back to the one beneath. When the last owner lets go, the light goes back to what it was: the room’s again, on or off, in the room’s style as it is now; off if it was off; or, if a person had set it, their values, still manual. A release without targets releases all of that owner’s lights. See owners stack . The activity lighting controller does this for you in a home theatre ."
 },
 {
  "title": "Light your first room",
  "section": "Settings that matter first",
  "description": "First settings Setting Default Set it to Targets JSON [] Your lights’ ids (and onOffOnly for a light that only",
  "url": "guide-room-lighting.html#settings",
  "text": "First settings Setting Default Set it to Targets JSON [] Your lights’ ids (and onOffOnly for a light that only switches); their topics are their adapters’. Turn-on transition seconds (room) 1 How fast a light fades in when switched on. Wake time / Bed time (policy) 07:00 / 23:00 When the lights should start brightening and finish winding down. Or choose a Schedule . Daytime brightness % / Daytime kelvin (policy) 100 / 6500 The daytime level. Sleep brightness % / Sleep kelvin (policy) 1 / 2200 The night and sleep level. Restyle transition / Restyle interval (policy) 60 / 60 seconds How gently and how often the room follows the circadian curve. The interval is at least 10 seconds. Start in sleep mode (policy) Off Whether the policy starts in sleep mode. Area, Publish, Broker Empty, Don’t publish, none Leave off for a first room. The area is needed only when publishing; see Home Assistant ."
 },
 {
  "title": "Light your first room",
  "section": "Check the result",
  "description": "The controller’s status shows whether it has a style and the counts, for example styled · 1 on · 0 manual . Th",
  "url": "guide-room-lighting.html#check",
  "text": "The controller’s status shows whether it has a style and the counts, for example styled · 1 on · 0 manual . The dot is yellow whenever a light is manual; otherwise it is green while it has a style and grey without one. The circadian lighting policy’s own status shows the style it sends, such as day · 80% 4100K , sleep · 1% 2200K or off . Read the status What you see What it means styled The room has a style in force from a circadian lighting policy. unstyled No style: no policy is wired in, or the last style ran out. (With circadian lighting off, the policy sends its daytime style.) invalid configuration A setting it can’t use, such as an Area missing while it publishes, or Targets JSON that gives a light’s topics in place of its id: the node’s error says which. … 1 manual (yellow dot) A person set a light; styles leave it alone. … 1 overridden An owner such as an activity holds a light. Wire a Debug node to the controller’s light commands output (its first) to see each command as msg.light , naming the target and the source that asked for it. The light’s node publishes to <base>/<name>/set itself, through its Broker, with a payload such as {state: \"ON\", brightness, color_temp, transition} : watch that topic with an MQTT client. After a restart without a context store, the room leaves every light as it is: a style restyles a light only once an intent or release names it, someone switches it on with a bare ON, or circadian lighting is switched on. To bring a light that is on back into step, switch circadian lighting on, or let motion or a wall switch name it. Sources: room lighting controller editor settings and help; examples/Room lighting.json; observation tagging and status text from the room lighting controller source."
 },
 {
  "title": "Light a room from motion",
  "description": "Turn motion and presence sensors into room occupancy, and occupancy into lights that come on when the room is in use and dark enough, then go off once it has been empty for a while.",
  "url": "guide-motion-occupancy.html",
  "text": "Turn motion and presence sensors into room occupancy, and occupancy into lights that come on when the room is in use and dark enough, then go off once it has been empty for a while."
 },
 {
  "title": "Light a room from motion",
  "section": "Before you wire it",
  "description": "Two nodes sit between your sensors and the room lighting controller. The occupancy fusion node ( occupancy und",
  "url": "guide-motion-occupancy.html#before",
  "text": "Two nodes sit between your sensors and the room lighting controller. The occupancy fusion node ( occupancy under home lighting in the palette) combines motion and optional presence into one occupied or vacant event. The motion lighting policy ( motion policy under home lighting in the palette) turns occupancy and light level into lighting intents for the room lighting controller. Motion establishes occupancy. Presence, such as an mmWave sensor, can hold occupancy that motion established, but never establishes it by itself. Both nodes read the sensors’ own MQTT messages, for example from Zigbee2MQTT; Home Assistant is not in the path. Each message names its kind in msg.source , with a plain value as the payload: Sensor messages Sensor Send to msg.source msg.payload Motion (PIR) occupancy fusion \"motion\" true / false ; \"on\" , \"occupied\" , \"active\" , \"detected\" or their opposites \"off\" , \"clear\" , \"inactive\" , \"not_detected\" . Anything else, such as a device’s own report as an object like {occupancy: true} , isn’t acted on: the node warns once per deploy and says so on its status. Send true or false , as the sensor nodes do, or use a change node to set the payload to the boolean. Presence (optional) occupancy fusion \"presence\" The same values. Ignored unless Presence sensor is set to hold. Light level (optional) motion lighting policy \"illuminance\" A number in lux, or an object with an illuminance or illuminanceLux field. A value the node can’t read as on or off is ignored. Without any illuminance reading, the policy treats the room as dark enough. Wall switches go to the switch lighting policy, not here: see Wall switches ."
 },
 {
  "title": "Light a room from motion",
  "section": "Wire sensors to the room controller",
  "description": "Occupancy flows one way: sensors into occupancy fusion, its events into the motion policy, and the policy’s in",
  "url": "guide-motion-occupancy.html#wiring",
  "text": "Occupancy flows one way: sensors into occupancy fusion, its events into the motion policy, and the policy’s intents into the room lighting controller, which owns the light commands. Occupancy fusion Motion + presence → occupied → Motion lighting policy Occupancy + lux → ON / OFF intents → Room lighting controller Owns the light commands zigbee2mqtt sensor: output 1 (motion, presence) → occupancy fusion · output 2 (illuminance) → motion policy Broker Optional publishing, through each node’s Broker setting Sensors feed occupancy fusion; occupancy and light level feed the motion policy; its intents feed the room controller. The table below names every port. Connections From Connect to Why A sensor adapter ( zigbee2mqtt sensor , Everything Presence One , Apollo R PRO-1 ), output 1 (or for another sensor, an MQTT in with msg.source set) occupancy fusion input The raw readings to combine: msg.source \"motion\" or \"presence\" . occupancy fusion output 1 motion policy input Occupancy events: msg.source = \"occupancy\" with msg.payload.occupied . A sensor adapter, output 2 (or an MQTT in, msg.source = \"illuminance\" ) motion policy input Lights come on only when it is dark enough. motion policy output 1 room lighting controller input Lighting intents in msg.lighting . occupancy fusion and motion policy Broker settings Node-RED’s MQTT broker node, needed only when publishing is on Their MQTT publications. No wire. Occupancy fusion sends occupied: true on every motion edge from off (or not yet seen) to on, even when the room is already occupied, as happens when presence held it between motion reports; each one makes the policy cancel its countdown and, if enabled and dark enough, send ON again. Only a repeated motion-on while motion is still on is dropped. Motion going off sends occupied: false unless presence is holding the room, and the first motion reading the node has seen (nothing saved yet) sends it if it is off, even when the room is already vacant. Choose the presence mode. On occupancy fusion, Presence sensor defaults to “None (PIR only)”. Choose “Hold occupancy (PIR + mmWave)” if you wire a presence sensor in. Name the lights. ON targets and OFF targets on the motion policy are JSON arrays of target ids from the room controller’s Targets JSON . Both default to [\"main\"] , the target id in the example flow. Set the vacancy time and lux cutoff. See Vacancy delay and other settings below."
 },
 {
  "title": "Light a room from motion",
  "section": "Vacancy delay and other settings",
  "description": "When occupancy turns on, the policy cancels any pending switch-off and, if motion lighting is enabled and the ",
  "url": "guide-motion-occupancy.html#settings",
  "text": "When occupancy turns on, the policy cancels any pending switch-off and, if motion lighting is enabled and the light level is at or below the cutoff, sends ON to the ON targets. When occupancy turns off, it starts a countdown of Vacancy seconds ; when that runs out it sends OFF to the OFF targets. Motion policy settings Setting Default What it does ON targets [\"main\"] Lights switched on when the room becomes occupied. OFF targets [\"main\"] Lights switched off when the vacancy time runs out. Vacancy seconds 120 How long the room stays vacant before the OFF intent. Lux cutoff 10 The brightest light level, in lux, at which occupancy still switches lights on. Maximum pause (s) 600 How long a pause lasts unless sent again. Other flows can change the vacancy time and cutoff without opening the editor: Function → motion policy · change the vacancy time msg.source = \"delay\"; msg.payload = 300; // seconds, the same unit as Vacancy seconds return msg; Function → motion policy · change the lux cutoff msg.source = \"illuminance-cut-off\"; msg.payload = 20; return msg; A delay or illuminance-cut-off message overrides the setting until a deploy changes Vacancy seconds or Lux cutoff in the editor; the new setting then applies. Keeping the override across a restart or redeploy needs a file context store ."
 },
 {
  "title": "Light a room from motion",
  "section": "Switch it off, or pause it",
  "description": "The motion policy has two ways to stop acting on occupancy. They look alike but belong to different people. To",
  "url": "guide-motion-occupancy.html#enable-pause",
  "text": "The motion policy has two ways to stop acting on occupancy. They look alike but belong to different people. To switch every room’s motion lighting at once, send area-enabled to each policy. Enable versus pause msg.source Payload Who it is for \"area-enabled\" true or false The user’s own switch for this node’s motion lighting. It stays as set, and is what the Home Assistant motion lighting switch shows and sets. \"pause\" true pauses, false releases; msg.owner is required Other flows, such as a moving cover. Each owner holds its own pause, and motion lighting resumes once every owner has released it or its pause has run out ( Maximum pause , sent again to renew). Motion lighting acts only while it is switched on and no owner holds a pause. Switching it off or pausing it cancels a pending vacancy countdown. If the room goes vacant meanwhile, the countdown starts when motion resumes, so lights left on during a pause, an activity or a scene still go off in an empty room. Cover controller output 3 → Function → motion policy · pause while moving msg.source = \"pause\"; msg.owner = \"study blind\"; // a name of its own for each pauser return msg; // keep the boolean payload Never pause with the enable. A pause never changes the enable, which is the user’s own. A flow that sends area-enabled false to pause motion overwrites what the user chose, and can leave motion lighting off for good if the true never comes. See Wire a cover ."
 },
 {
  "title": "Light a room from motion",
  "section": "When a person changes a light",
  "description": "The OFF intent carries vacantSince , the time the room went vacant. The room lighting controller keeps on any ",
  "url": "guide-motion-occupancy.html#manual",
  "text": "The OFF intent carries vacantSince , the time the room went vacant. The room lighting controller keeps on any light a person set after that time: they are using it, so motion doesn’t switch it straight off. A light a person set before the room went vacant is still switched off when the vacancy time runs out. A light another owner holds, such as an activity or a scene, is left alone by motion ON and OFF; its other targets are still handled. Switching a light from a wall switch goes through the switch policy, which marks the press as a person’s. Your flow decides who a request is from; the room controller doesn’t guess, and values alone don’t count as a person’s change. When a request comes from a person, for example a dashboard slider, set person: true (or manual: true ) on the intent you send the room controller. A light set that way after the room went vacant stays on when motion’s OFF arrives. Function → room controller · a dashboard slider, from a person msg.lighting = { kind: \"intent\", targets: [\"main\"], state: \"ON\", values: {brightnessPct: msg.payload}, person: true }; return msg; The room controller’s control states are described in its control state . Without a context store, a restart forgets who is in the room. A motion policy that starts with nothing saved (its first deploy, or a redeploy or restart without a context store) counts the room as vacant from then. Unless occupancy is reported within Vacancy seconds , it sends its OFF intent, so someone sitting still in a lit room has the lights switched off unless motion is seen. The room controller has also forgotten which lights a person set. A file context store keeps both; a running countdown then carries on."
 },
 {
  "title": "Light a room from motion",
  "section": "Show it in Home Assistant (optional)",
  "description": "Both nodes can publish their state over MQTT, through their Broker. Publishing is off until you switch it on, ",
  "url": "guide-motion-occupancy.html#publishing",
  "text": "Both nodes can publish their state over MQTT, through their Broker. Publishing is off until you switch it on, and then the node needs an Area ; topics use it in lowercase, with spaces and other characters as _ . Choose its Broker , through which it publishes: a node set to publish without one keeps doing its job but publishes nothing, and says so on its status. What each node publishes Node Topics With Home Assistant discovery occupancy fusion Retained ON / OFF on home/<area>/occupancy/state ; online / offline on home/<area>/occupancy/availability An occupancy binary sensor motion policy Retained ON / OFF on home/<area>/motion/enabled/state ; the vacancy delay in seconds on home/<area>/motion/delay/state ; online / offline on home/<area>/motion/availability A motion lighting switch and a vacancy delay number While it publishes ( Publish set to MQTT state or more), the motion policy also acts on ON / OFF sent to home/<area>/motion/enabled/set and a delay of 0 to 86400 seconds sent to home/<area>/motion/delay/set , rounded to whole seconds, as the area-enabled (with true or false ) and delay inputs do. Retained messages on these topics are ignored. It reads them itself, through its Broker ; sent by wire, they aren’t acted on. The switch shows and sets this node’s enable. Discovery comes with the MQTT state ( Publish set to MQTT state and Home Assistant discovery ), and the Discovery prefix defaults to homeassistant . Each node announces itself once the flows have started, and again when it receives msg.source = \"startup\" . More in Home Assistant ."
 },
 {
  "title": "Light a room from motion",
  "section": "Check the result",
  "description": "Import the Room lighting example to try this without sensors: its “motion detected” Inject sends true with msg",
  "url": "guide-motion-occupancy.html#check",
  "text": "Import the Room lighting example to try this without sensors: its “motion detected” Inject sends true with msg.source = \"motion\" , and “illuminance 5 lx” sends 5 with msg.source = \"illuminance\" . Then read the node status under each node: With sensors, import the Presence and motion example : a zigbee2mqtt sensor, an Everything Presence One and an Apollo R PRO-1 feeding occupancy fusion (presence holds) and the motion lighting policy. Keep the ones you have. Read the node status What you see What it means Occupancy: occupied · pir on (green) Motion has established occupancy. With presence on hold, presence on or off is added once a presence reading arrives. Occupancy: vacant · pir off (grey) Every source is inactive; if motion lighting is enabled, the motion policy starts its vacancy countdown. Motion policy: enabled · 5 lux · 120s (green) Motion lighting is on, with the last light level and the vacancy time in use. lux ? means no illuminance has arrived yet. Motion policy: paused or disabled (grey) An owner holds a pause, or an enable is off. Occupancy sends no ON. Connect a Debug node to the motion policy’s output 1 to see each intent: msg.lighting with kind: \"intent\" , the targets and state: \"ON\" or \"OFF\" . An OFF intent from the countdown also carries vacantSince . If occupancy turns on but no ON appears, check the light level against Lux cutoff . Sources: the 4.0.0 release notes; occupancy fusion and motion lighting policy editor help and defaults; Room lighting example flow."
 },
 {
  "title": "Wire wall switches",
  "description": "Turn wall switch flips and button presses into lighting requests through the switch lighting policy node. A single press toggles the room’s lights; a double press sets them to full brightness and marks them as set by a person.",
  "url": "guide-wall-switches.html",
  "text": "Turn wall switch flips and button presses into lighting requests through the switch lighting policy node. A single press toggles the room’s lights; a double press sets them to full brightness and marks them as set by a person."
 },
 {
  "title": "Wire wall switches",
  "section": "Before you wire it",
  "description": "This guide adds a wall switch or button to a room that already has a room lighting controller ( home-lighting-",
  "url": "guide-wall-switches.html#before",
  "text": "This guide adds a wall switch or button to a room that already has a room lighting controller ( home-lighting-room-controller ). The switch goes to its own node, the switch lighting policy ( home-lighting-switch-policy , shown on the canvas as switch policy ). It turns what the switch reports into msg.lighting intents for the room controller. It knows nothing about occupancy or motion. Every message names its kind in msg.source . The policy accepts three kinds: Switch messages the policy accepts msg.source msg.payload Use it for \"switch\" {state: true} or {state: false} A wall switch that reports its position (raw edges). The state must be a boolean; anything else is ignored. \"switch-action\" \"single\" or \"double\" , or {action} with that action alone A button that already reports which press it saw (pre-classified actions), such as the zigbee2mqtt button node sends. Case does not matter. A device’s own report wired in (an object with other fields beside action ) isn’t acted on: send {action} alone. \"switch-availability\" true , \"online\" , \"available\" or \"on\" ; false , \"offline\" , \"unavailable\" or \"off\" Whether the switch device is reachable. A raw switch report can carry the time it was observed in msg.observedAt or payload.observedAt . Without one, the policy uses the time the message arrived; a retained report without one has no time, so the status shows stale with age ? . The policy commands nothing itself. The room controller sends the light commands, straight to the lights over MQTT. Home Assistant is not in this path."
 },
 {
  "title": "Wire wall switches",
  "section": "Wire the switch to the room",
  "description": "One switch policy feeds one room controller. Convert your switch’s reports into one of the messages above on t",
  "url": "guide-wall-switches.html#wiring",
  "text": "One switch policy feeds one room controller. Convert your switch’s reports into one of the messages above on the way in. Switch reports An adapter, or your own MQTT in → switch policy Presses → lighting intents → Room lighting controller Owns the light commands Each light’s adapter → broker Each light’s own messages Connections From Connect to Why Switch reports, converted switch policy input msg.source = \"switch\" with a boolean state , or \"switch-action\" with the press. Switch availability, converted switch policy input msg.source = \"switch-availability\" , so the policy knows when the switch is offline. switch policy output Room lighting controller input The policy’s only output carries the msg.lighting intents. Room lighting controller output 1 Each light’s adapter (a zigbee2mqtt light) The light commands. Each adapter publishes them through its Broker, and tells the room’s commands from other people’s by watching the light’s /set topic. See Wire the room . A raw switch needs its report turned into a boolean. In a Function node between MQTT in and the policy: Function → switch policy · raw switch report msg.source = \"switch\"; msg.payload = {state: msg.payload.state === \"<your device’s on value>\"}; return msg; A button whose message already has an action of single or double needs the source set and the action alone kept: the policy doesn’t act on a device’s whole report. Function → switch policy · pre-classified button msg.source = \"switch-action\"; msg.payload = {action: msg.payload.action}; return msg; Match the targets. Set the policy’s Targets to the ids of the room controller targets the switch controls. The default is [\"main\"] . Keep the window short. Leave Raw-edge window ms at 500 unless two quick flips are not being seen as a double press. Try it without a switch. The Room lighting example has a “wall switch edge” Inject node that sends msg.source = \"switch\" with {\"state\":true} into a switch policy wired to a room controller. Zigbee2MQTT buttons. The Wall buttons example wires a zigbee2mqtt button node per supported model (SONOFF SNZB-01, IKEA RODRET, Philips Hue tap dial) into the switch policy and a room."
 },
 {
  "title": "Wire wall switches",
  "section": "Wire a Shelly relay behind a wall switch",
  "description": "A common way to keep smart bulbs on a wall switch: put a Shelly Gen2-or-later relay behind the switch, keep th",
  "url": "guide-wall-switches.html#shelly-relay",
  "text": "A common way to keep smart bulbs on a wall switch: put a Shelly Gen2-or-later relay behind the switch, keep the relay on so the bulb always has power, and detach the switch from the relay. Each press then goes out over MQTT, for Node-RED to act on, instead of cutting the bulb’s power. Mains wiring is dangerous. Leave it to a qualified electrician. Wiring a relay into a light circuit means working on mains voltage, and local regulations say who may do it and how. Switch off the circuit breaker and check there is no voltage at the wires before touching them. Shelly’s own diagram and instructions for your exact model are the authority; the drawing below only shows the idea. The wall switch doesn’t cut power. The relay stays on, so the bulb holder stays powered whatever the switch’s position. To cut power to the light, for example to change a bulb, switch the relay off from the Shelly’s own app or web page, or from Home Assistant if it shows the relay. For any work on the fitting or the wiring, switch off the circuit breaker. Keep within the relay’s rating. Shelly gives the 1PM Gen3 a maximum switching current of 16 A at 240 V~, and asks for a circuit breaker of at most 16 A rated current. Check the rating for your model and the load on the circuit. The switch works only while Node-RED and MQTT do. If Node-RED, the MQTT broker or the relay’s network connection is down, pressing the wall switch does nothing: the bulb stays as it was, and keeps its power. The fallback script below makes the switch work as an ordinary switch then. Don’t use the wall switch to change a bulb. With the fallback script, a wall switch that cut the power while Node-RED was away has the relay switched back on as soon as Node-RED returns, so the bulb holder can come back on in your hands. Switch the relay off from its app or web page, where it stays off, or switch off the circuit breaker. A relay behind a wall switch, keeping a smart bulb powered The line conductor goes to the relay’s L terminal and, through the wall switch, to its SW input. The neutral goes to the relay’s N terminal and to the bulb. The relay’s O output feeds the bulb. L (line) N (neutral) Wall switch Shelly 1PM Gen3 relay stays on L N SW O Smart bulb Our simplified drawing, based on Shelly’s wiring instructions for the Shelly 1PM Gen3 : the load to O and neutral, line to an L terminal, neutral to an N terminal, and the switch between SW and a spare L terminal. Relays with potential-free contacts, such as the Shelly Plus 1 and Shelly 1 Gen3 , have a separate I terminal that feeds O; follow their own diagrams. Detach the switch from the relay. In the device’s web interface or app, set the output type to Detached Switch (in the API, the switch’s in_mode is detached ). The input then no longer changes the relay, so a press can’t cut the bulb’s power. Say what kind of switch it is. Set the input mode to Switch for a toggle switch that stays where you put it, or Button for a momentary push button (the input’s type is switch or button ). A toggle switch reports its on/off position; a button reports pushes, such as single_push , double_push and long_push . Keep the relay on. Switch the output on, and set Action on power on to Turn ON ( initial_state on ), so the bulb has power again after a power cut rather than waiting for someone to switch the relay back on. Turn on MQTT. Under Settings → Connectivity → MQTT , enable MQTT and set your broker as the server; the device restarts to apply it. Leave RPC status notifications over MQTT on (the default): input changes and button pushes arrive on <prefix>/events/rpc , and the device reports true or false on <prefix>/online . The topic prefix is the device ID unless you set your own; note it. Bring the presses into Node-RED. Add a shelly switch node. Set its Broker , its MQTT topic prefix to the device’s prefix, its Switch ID to 0 (or the switch your wall switch is wired to), and leave Mode on reading the device’s own setup. It subscribes to <prefix>/# and publishes to the device itself. Wire its first output into this guide’s switch policy. The Broker is required: without one the node is an invalid configuration. Each time the broker connects, and whenever the device comes online, the node asks the device how it is set up, and its status shows what it found, such as detached with a switch or a button. It then sends the policy a toggle switch’s flips as edges, with the device’s status first as the baseline so the first flip after a deploy counts as a press, a button’s single, double and long pushes as actions, and the device going offline or online as availability. The switch policy acts on single and double pushes; a long push reaches it and does nothing, which the policy says once per deploy, in a warning and a note on its status. The node never commands a detached relay. If the relay reports off, for example after a fallback press below, its status says the bulbs have lost power. If the device’s setup can’t be read, the status says so and nothing is passed on until you set Mode to detached. See Wire a shelly switch for its settings. Sources: Shelly’s knowledge base for the 1PM Gen3 (wiring, rating and safety), the 1 Gen3 web interface guide (setting names), and the Gen2 API for Switch , Input , MQTT , notifications and RPC channels ."
 },
 {
  "title": "Wire wall switches",
  "section": "When the relay is the light",
  "description": "With ordinary bulbs, the relay itself switches the light. Set the device up as above, but leave out keeping th",
  "url": "guide-wall-switches.html#shelly-relay-light",
  "text": "With ordinary bulbs, the relay itself switches the light. Set the device up as above, but leave out keeping the relay on: the room switches it. The shelly switch node is then both the wall switch’s adapter and the light’s. Add the light to the room. In the room controller’s Targets JSON, give the relay an id and mark it on/off only: [{\"id\": \"main\", \"onOffOnly\": true}] . Give the shelly switch node that Target. Set its Target to main . Wire the room controller’s light commands output (its first) into the node, and the node’s readings output (its second) back into the room. Its first output still carries the presses to the switch policy, whose intents go to the room. Press the switch. The press reaches the room as a person’s intent; the room sends the light on or off; the node switches the relay and reports what it did. Motion, scenes and activities switch the same relay through the room. A change made elsewhere, such as the Shelly app, reaches the room as a person’s. The Shelly switch example (Import → Examples) wires exactly this, through one broker config node whose host you set."
 },
 {
  "title": "Wire wall switches",
  "section": "Keep the wall switch working without Node-RED",
  "description": "A small script on the relay covers the times Node-RED can’t answer. While the relay’s MQTT connection is down,",
  "url": "guide-wall-switches.html#shelly-fallback",
  "text": "A small script on the relay covers the times Node-RED can’t answer. While the relay’s MQTT connection is down, or Node-RED has announced itself offline, a press at the wall toggles the relay, cutting or restoring the bulb’s power like an ordinary switch. When the connection is back and Node-RED announces itself online, the script switches the relay back on if a fallback press switched it off, so the bulb has power again for Node-RED to control. A relay a person switched off, from the app or the web page, stays off. The rest of the time the script never touches the relay. First, tell Node-RED to announce itself. Open the MQTT broker node your flows use and, on its messages settings, set a Birth message with payload online , and a Close message and Will message with payload offline , all on the same topic (for example node-red/status ) and all retained. The broker sends the will message for Node-RED when its connection drops, and the retained message tells the script where things stand whenever it subscribes. Without these messages the script can tell only when the relay loses MQTT, not when Node-RED stops. Add the script to the relay. In the relay’s web interface, open Scripts , choose Create script , give it a name, and paste in wall-switch-fallback.js . MQTT must be on, as set up above. Set it up. At the top of the script, set nodeRedTopic to the broker node’s topic and nodeRedOnline to its birth payload, and inputId and switchId if your wall switch isn’t on input 0 and switch 0. Start it, and start it with the relay. Choose Save , then Start , and in the scripts list turn on Run on startup . The console below the editor says which topic the script is waiting for, warns if nothing has arrived on it after a minute, and shows when the fallback starts and ends. What it can’t see The script knows only whether the relay reaches the broker and what Node-RED last announced. If Node-RED is up but the flow that handles the switch isn’t working, presses still go to Node-RED and do nothing. Until anything arrives on the topic, after the script starts or if the broker has lost its retained messages, it falls back only while the relay’s MQTT connection is down. A full deploy in Node-RED sends the close message and then the birth message, so presses toggle the relay for those few seconds. In the fallback, a toggle switch’s position no longer says whether the light is on: each flip toggles it. For any work on the fitting or the wiring, switch off the circuit breaker. Script: shelly/wall-switch-fallback.js , tested in the package’s suite against a simulated device. Sources: Shelly’s scripting overview , tutorial (adding a script), language reference , the Shelly , MQTT and Timer script APIs, and the Switch component ( Switch.Toggle ’s was_on )."
 },
 {
  "title": "Wire wall switches",
  "section": "What each press requests",
  "description": "With raw edges, the policy times changes of the switch’s state. A change starts the raw-edge window. A second ",
  "url": "guide-wall-switches.html#presses",
  "text": "With raw edges, the policy times changes of the switch’s state. A change starts the raw-edge window. A second change inside it is a double press; when the window ends with no second change, it is a single press. A report that repeats the current state is not a press. Presses and requests Press Raw switch Pre-classified action Intent sent Single One change, no second within the window \"single\" state: \"TOGGLE\" Double Two changes within the window \"double\" state: \"ON\" , manual: true , values: {brightnessPct: 100} Anything else, such as a hold — Other actions Nothing; traced as unsupported-action Every intent names the policy’s targets and carries source: \"wall\" and person: true . A double action on the default target sends: switch policy → room lighting controller · double press msg.lighting = { kind: \"intent\", targets: [\"main\"], state: \"ON\", source: \"wall\", person: true, manual: true, values: {brightnessPct: 100} }; The room controller resolves TOGGLE per light: off if it last set or saw the light on, otherwise on. A light switched on by a single press gets the room’s style (from a circadian lighting policy) when the room has one and the light is under its control. A pre-classified action cancels a raw press still waiting for its window to end."
 },
 {
  "title": "Wire wall switches",
  "section": "Presses, motion and manual lights",
  "description": "Because every press carries person: true , the room controller treats it as a person’s choice: Motion keeps it",
  "url": "guide-wall-switches.html#ownership",
  "text": "Because every press carries person: true , the room controller treats it as a person’s choice: Motion keeps its hands off. The motion policy’s vacancy OFF carries vacantSince . The room controller ignores it for a light a person set after the room went vacant (traced as person-set-after-vacancy ). Presses reach held lights. A light held by an owner, such as an activity, ignores owner-less intents like motion, but a press still reaches it. A double press makes the light manual. It sends manual: true , so the room’s style then leaves it alone. Switching circadian lighting on returns manual lights to the room’s control. Switching off hands the light back. A light switched off by a person or its owner returns to in-control . Switches don’t go to the motion policy. Switch messages sent to the motion lighting policy are ignored. Wire switches only to the switch policy."
 },
 {
  "title": "Wire wall switches",
  "section": "Retained reports and restarts",
  "description": "The policy keeps the switch’s last known state (its baseline) in the node’s context, so a flip after a restart",
  "url": "guide-wall-switches.html#restart",
  "text": "The policy keeps the switch’s last known state (its baseline) in the node’s context, so a flip after a restart is still measured against it. Retained reports are not presses. A raw report with msg.retain = true only re-baselines the state. A retained switch-action is ignored. Mark a first read and polled snapshots. Set msg.baseline = true on a report you asked the device for, so it updates the baseline without counting as a press. With no baseline, the first report is a press. On a policy that does not yet know the switch’s state, the first report that is neither retained nor marked baseline counts as a change and sends a single-press TOGGLE . Mark a first read with msg.baseline = true . Offline means start again. After the switch reports unavailable, its first report when it returns re-baselines instead of counting as a press. Node context is kept in memory unless you set up a context store, so a restart or redeploy clears the baseline, and the room controller forgets which lights a person set. See Recommended setup: a file context store ."
 },
 {
  "title": "Wire wall switches",
  "section": "A wall switch through the shelly switch node",
  "description": "A wall switch wired to a Gen2-or-later relay in detached mode keeps the relay on to power smart bulbs and repo",
  "url": "guide-wall-switches.html#shelly-switch",
  "text": "A wall switch wired to a Gen2-or-later relay in detached mode keeps the relay on to power smart bulbs and reports each press over MQTT. The shelly switch node turns those reports into this policy’s inputs, with no function nodes: a toggle switch’s flips as edges (the device’s status first, as the baseline), a push button’s presses as actions, and the device going offline or online as availability. It reads the device’s mode and input type itself. To set up the relay and wire the node, see Wire a Shelly relay behind a wall switch and Wire a shelly switch ."
 },
 {
  "title": "Wire wall switches",
  "section": "A Zigbee2MQTT button or remote",
  "description": "The zigbee2mqtt button node connects one button of a Zigbee2MQTT button or remote: its output into the switch ",
  "url": "guide-wall-switches.html#z2m-button",
  "text": "The zigbee2mqtt button node connects one button of a Zigbee2MQTT button or remote: its output into the switch policy. Choose its Broker , set the Friendly name , pick the Model , and for a remote with several buttons the Button : one node per button. Each supported model’s presses are a fixed list from its Zigbee2MQTT device page, mapped to single, double and long; a dial turn or a dimming hold isn’t a press, and is said once rather than guessed. See its supported models : on the IKEA RODRET a double press isn’t supported, as the remote sends it as two presses. A Zigbee2MQTT button’s whole state wired into the policy as switch-action isn’t acted on, as it repeats the last action: the policy warns once per deploy and shows device report not used: send {action} on its status. Wire this node in its place, or a change node that keeps only the action."
 },
 {
  "title": "Wire wall switches",
  "section": "Settings",
  "description": "switch policy settings Setting Default What it does Name empty Names the node on the canvas; when empty, the l",
  "url": "guide-wall-switches.html#settings",
  "text": "switch policy settings Setting Default What it does Name empty Names the node on the canvas; when empty, the label comes from the Area. Area empty Names the node on the canvas (“<Area> switch policy”). Targets [\"main\"] The room controller targets a press controls. A non-empty JSON array of strings. Raw-edge window ms 500 How long after a change a second change counts as a double press. Zero or more. Input freshness seconds 3600 How long since the last report before the switch shows as stale. Must be more than zero."
 },
 {
  "title": "Wire wall switches",
  "section": "Stop or open a cover from a button",
  "description": "The switch policy only makes lighting intents. To make a button stop a moving cover, or open it otherwise, sen",
  "url": "guide-wall-switches.html#covers",
  "text": "The switch policy only makes lighting intents. To make a button stop a moving cover, or open it otherwise, send its request to the cover controller with msg.stopIfMoving = true . See Leave a person’s move alone in the covers guide."
 },
 {
  "title": "Wire wall switches",
  "section": "Check the result",
  "description": "The policy’s status shows how much it trusts what it knows about the switch. Read the status What you see What",
  "url": "guide-wall-switches.html#check",
  "text": "The policy’s status shows how much it trusts what it knows about the switch. Read the status What you see What it means switch fresh · <age> The switch reported within the freshness time. switch stale · <age> The last report is older than the freshness time, has no usable timestamp (shown as age ? ), or came before the flows started and nothing has confirmed it since. awaiting switch baseline The policy does not yet know the switch’s state. switch unavailable The switch was reported unavailable. Connect a Debug node to the policy’s output and press the switch: a single press shows a TOGGLE intent; a double press shows the full-brightness ON intent. Then check the room controller’s commands reach the light. Sources: the switch lighting policy, motion lighting policy, room lighting controller and cover controller help; contract-examples/switch-gestures.mjs ; examples/Room lighting.json ."
 },
 {
  "title": "Share a house schedule",
  "description": "Give many rooms one wake time and one bed time. Each circadian lighting policy follows the house schedule without wires, and an optional MQTT node lets Home Assistant change the times.",
  "url": "guide-house-schedule.html",
  "text": "Give many rooms one wake time and one bed time. Each circadian lighting policy follows the house schedule without wires, and an optional MQTT node lets Home Assistant change the times."
 },
 {
  "title": "Share a house schedule",
  "section": "Before you wire it",
  "description": "A circadian lighting policy styles the rooms it is wired to by a wake time and a bed time (default 07:00 and 2",
  "url": "guide-house-schedule.html#before",
  "text": "A circadian lighting policy styles the rooms it is wired to by a wake time and a bed time (default 07:00 and 23:00 ). Levels rise to the daytime level over the hour after waking, stay at the daytime brightness and colour through the day, wind down to the sleep settings over the three hours before bed, and stay at the sleep settings until you wake. Without a schedule, every policy keeps its own two times. The house schedule ( home-house-schedule ) holds one wake and bed time for every circadian lighting policy that uses it. It is a configuration node , like an MQTT broker: it has no wires and does not sit on the canvas. You choose it in each policy’s Schedule setting, and it appears with the editor’s other configuration nodes. The house schedule owns when (wake and bed); each policy owns the levels over the day and its own sleep mode. You need at least one circadian lighting policy already wired into a room lighting controller. Times are 24-hour HH:MM in the Node-RED host’s local time. Docker containers default to UTC: set the container’s TZ if the host should follow a local timezone. The house schedule MQTT node is optional. Policies follow the schedule without it; add it when you want the times on MQTT or in Home Assistant. House schedule settings Setting Default What it does Name house Labels the schedule and names its topics, home/<name>/schedule/... . Needs a letter or digit. In topics the name is lower-cased and other characters become _ : Main House publishes on home/main_house/schedule/... . Wake time 07:00 When the rooms start to brighten. Bed time 23:00 When the rooms reach the sleep settings. It must differ from the wake time. A bed time after midnight, or a wake time later than the bed time, works."
 },
 {
  "title": "Share a house schedule",
  "section": "Share one schedule between rooms",
  "description": "Circadian lighting policies reference the schedule; only the optional MQTT node has wires. Each policy hears o",
  "url": "guide-house-schedule.html#wiring",
  "text": "Circadian lighting policies reference the schedule; only the optional MQTT node has wires. Each policy hears of every change as it happens and restyles its rooms. house schedule MQTT Publishes the times · takes changes ⇢ house schedule Configuration node · no wires ⇢ Circadian lighting policies Schedule: house house schedule MQTT ⇄ broker Its Broker setting · set topics in, retained times out The dashed arrows are settings that reference the house schedule, not wires. The house schedule MQTT node reaches the broker through its Broker setting: no wires at all. What connects to what From Connect to Why Circadian lighting policy Schedule setting house schedule The policy takes its wake and bed times from it. No wire. house schedule MQTT Schedule setting house schedule Required. The node publishes and changes this schedule. No wire. house schedule MQTT Broker setting Node-RED’s MQTT broker node It publishes the times, availability and Home Assistant discovery, and reads home/<name>/schedule/wake-time/set and bed-time/set , itself. No wire. Required: without one the node is an invalid configuration. Add the schedule from a policy. Open a circadian lighting policy ( home-lighting-circadian-policy ) and set Schedule . Use the editor’s add button to create a house schedule, or pick one that already exists; the editor offers an existing schedule first for a new policy. Set the times once. Edit the house schedule’s Wake time and Bed time . Every policy that uses it follows these times, not its own Wake time and Bed time . Point the other policies at it. Choose the same schedule as Schedule in each policy that should share the times. Add the MQTT node if you want it. Drag a house schedule MQTT node ( house schedule mqtt under home house in the palette) onto the canvas, choose the schedule as its Schedule , and wire it to the broker as in the table. Use one per schedule: two would share the same topics and entities, and deleting one clears them for both until the other next starts. The importable example House schedule.json shows two areas, each with its own circadian lighting policy and room, sharing one schedule named house , with an Inject node that changes the wake time through the MQTT node."
 },
 {
  "title": "Share a house schedule",
  "section": "Change the times",
  "description": "Send changes to the house schedule MQTT node. It changes the shared schedule, and every policy following it re",
  "url": "guide-house-schedule.html#changes",
  "text": "Send changes to the house schedule MQTT node. It changes the shared schedule, and every policy following it restyles its rooms. Give new times as HH:MM , either one alone: Function → house schedule MQTT · wake earlier msg.lighting = {kind: \"schedule\", wakeTime: \"06:30\"}; return msg; Function → house schedule MQTT · set both times msg.lighting = {kind: \"schedule\", wakeTime: \"06:30\", bedTime: \"22:30\"}; return msg; Times that are not valid HH:MM , or a wake time equal to the bed time, are ignored. From MQTT, a time on a set topic does the same. A message is read as HH:MM or HH:MM:SS ; retained messages are ignored; anything else that isn’t a time is said, in a warning once per deploy and set not a time on the node’s status. House schedule topics (default name house ) Topic Direction Payload home/house/schedule/wake-time/set In A new wake time home/house/schedule/bed-time/set In A new bed time home/house/schedule/wake-time/state Out, retained The wake time in use, HH:MM:SS home/house/schedule/bed-time/state Out, retained The bed time in use, HH:MM:SS home/house/schedule/availability Out, retained online after the flows start; offline as the node stops (see below) With Publish set to MQTT state and Home Assistant discovery (the editor’s default for a new node; an imported flow without the setting gets MQTT state ), Home Assistant gets a Wake time and a Bed time entity under the Discovery prefix ( homeassistant ), named after the schedule so a replacement MQTT node keeps them. Changing one in Home Assistant sends it to the set topic, and the node acts on it, which it reads itself, through its Broker . See Home Assistant for the rest of the setup. The node’s own offline , and the clearing of its retained topics and entities when you delete it, reach the broker only on a “Modified nodes” or “Modified flows” deploy. On a full deploy, a restart or a crash, Node-RED closes the broker connection at the same moment, so set the MQTT broker node’s Birth message to online and its Close message and Will message to offline , all retained, on the availability topic. See Upgrading from 2.x in the release history. The node announces the times again each time its Broker connects, reconnects included. You can also send it msg.source = \"startup\" yourself. A changed time lasts until the setting changes. A time set by a message or from Home Assistant stays until a deploy gives the house schedule a different Wake time or Bed time ; that setting then applies. Without a file context store , a restart or redeploy also returns the schedule to its settings."
 },
 {
  "title": "Share a house schedule",
  "section": "Give a room its own times",
  "description": "A room that needs different times (a child’s room, say) gets its own circadian lighting policy, which sets Sch",
  "url": "guide-house-schedule.html#own-times",
  "text": "A room that needs different times (a child’s room, say) gets its own circadian lighting policy, which sets Schedule to none and keeps its own Wake time and Bed time . Following a schedule or not Policy’s Schedule Its times Its own wake and bed time topics and entities A house schedule The schedule’s, at every change Its wake-time/set and bed-time/set topics are ignored; its Home Assistant wake and bed time entities are cleared. None Its own settings While it publishes ( Publish set to MQTT state or more), published and changed under home/<area>/wake-time and bed-time , as the circadian lighting policy describes. Sleep stays per policy. A policy’s sleep mode still overrides the schedule, so one area can go to its sleep settings while the others follow the house times. Deleting a house schedule in the editor sets its policies to none, and they return to their own times rather than keeping the schedule’s last ones."
 },
 {
  "title": "Share a house schedule",
  "section": "Check the result",
  "description": "Read the outcome What you see What it means house schedule MQTT status wake 07:00 · bed 23:00 The times the sc",
  "url": "guide-house-schedule.html#check",
  "text": "Read the outcome What you see What it means house schedule MQTT status wake 07:00 · bed 23:00 The times the schedule is using now. It updates at every change. Policy status day · 80% 4100K or sleep · 1% 2200K The policy is styling its rooms by the times in use. Policy status … schedule missing: own times The policy names a schedule that is not running, as when it was deleted from the flows file. It keeps its own times until you choose a schedule or none. Retained home/<name>/schedule/wake-time/state and bed-time/state The MQTT node published the times; watch them with an MQTT client. A change restyles only the lights a room has been told about since it started. A light that nothing has named since a start with nothing saved can keep its start-time style; switch circadian lighting on, or let motion or a wall switch name it. Sources: the Upgrading from 2.x release notes; house schedule, house schedule MQTT and circadian lighting policy editor help and source; House schedule example flow."
 },
 {
  "title": "Scenes",
  "description": "Turn on “Exercise mode” or “Bath”: the room’s lights and sockets change and motion lighting pauses. When the scene ends, by request, a safety timer or something you choose, everything goes back.",
  "url": "guide-scenes.html",
  "text": "Turn on “Exercise mode” or “Bath”: the room’s lights and sockets change and motion lighting pauses. When the scene ends, by request, a safety timer or something you choose, everything goes back."
 },
 {
  "title": "Scenes",
  "section": "Before you wire it",
  "description": "A scene ( home-lighting-scene ) takes some of a room’s lights for a while. It holds each on or off with the va",
  "url": "guide-scenes.html#before",
  "text": "A scene ( home-lighting-scene ) takes some of a room’s lights for a while. It holds each on or off with the values you give it, and pauses motion lighting, so motion doesn’t switch the bath lights off or the exercise light back on. When it ends, each room gives its lights back what they were before the scene. You need a room lighting controller for the room, with each light and socket in its Targets JSON. A socket is a target marked \"onOffOnly\": true , through its own adapter. To pause motion lighting, a motion lighting policy wired into that room. To start and stop it from Home Assistant, an MQTT broker node, as for the other publishing nodes (see Home Assistant )."
 },
 {
  "title": "Scenes",
  "section": "Wire a scene",
  "description": "Import Scene from the examples (Import → Examples → @avantics/node-red-home-automation), or add a scene node f",
  "url": "guide-scenes.html#wiring",
  "text": "Import Scene from the examples (Import → Examples → @avantics/node-red-home-automation), or add a scene node from the palette. Scene connections From To Carries Scene output 1 Each room lighting controller whose lights it sets Owner intents as it starts, releases as it ends. Scene output 2 Each motion lighting policy to pause An owner pause, renewed every minute, lifted as it ends. Scene Broker setting Node-RED’s MQTT broker node When it publishes: its Home Assistant switch out, and Home Assistant’s ON and OFF in, announced again on each connect. No wire. Give each room it uses an Area. A scene names each light by its room’s Area and its id there, and a room acts only on a scene’s lights for its own Area, so two rooms may each have a main . Name it. The name is how its rooms, its motion policies and Home Assistant know it, so each scene needs its own: Exercise mode , Bath . Two scenes with one name would share an owner, and one ending would release the other’s lights; the editor marks a name another scene has. List its lights. One entry per light or socket, by its room’s Area and its id in that room’s Targets JSON: Exercise mode · main light off, TV socket on [{\"area\": \"gym\", \"target\": \"main\", \"state\": \"OFF\"}, {\"area\": \"gym\", \"target\": \"tv\", \"state\": \"ON\"}] Bath · two lights dimmed warm [{\"area\": \"bathroom\", \"target\": \"ceiling\", \"state\": \"ON\", \"brightnessPct\": 30, \"colorTempKelvin\": 2700}, {\"area\": \"bathroom\", \"target\": \"mirror\", \"state\": \"ON\", \"brightnessPct\": 50}] Brightness is 0-100 % and colour temperature in kelvin; a light given neither just switches on. A scene with no lights only pauses motion. Set its safety timer. It ends itself after 4 hours by default, so a scene left on doesn’t hold the room overnight. 0 turns the timer off. Start and end it. Send msg.scene = {kind: \"start\"} and msg.scene = {kind: \"end\"} from your flow, or use its Home Assistant switch (below)."
 },
 {
  "title": "Scenes",
  "section": "End it when something happens",
  "description": "When a device is switched off. Wire a power meter node on the device’s plug (a zigbee2mqtt power or shelly pow",
  "url": "guide-scenes.html#end-trigger",
  "text": "When a device is switched off. Wire a power meter node on the device’s plug (a zigbee2mqtt power or shelly power node) to the scene, and set the scene’s End below : once the device has been used (a reading at or above that many watts since the scene started), power below it, held for its seconds (60 by default), ends the scene, which shows off · ended by power . A reading at or above it starts the wait again, so a short dip doesn’t end it, and an idle device’s standby draw before it is used never does. The example flow does this with an inject standing in for the meter. On any other condition , such as the bath lights being switched off or a door opening, the condition lives in your flow: when it is met, send the scene an end, with what ended it. Change node · when your condition is met msg.scene = {kind: \"end\", by: \"door opened\"}; The scene shows off · ended by door opened . An end while it is off does nothing, so a condition that stays true can keep sending it. From a wall switch. To have a press of the room’s wall switch end the scene, wire the switch lighting policy ’s output to the scene too, through a Change node that sets the end. The press still reaches the room controller as before. Switch lighting policy output → Change node → scene msg.scene = {kind: \"end\", by: \"wall switch\"}; When the room goes vacant. Wire occupancy fusion ’s output 1 to the scene through a Switch node that passes only a vacancy ( msg.payload.occupied is false), then a Change node that sets the end. Occupancy fusion output 1 → Switch node (payload.occupied is false) → Change node → scene msg.scene = {kind: \"end\", by: \"vacant\"}; Occupancy fusion also reports a vacancy as it starts, when the room is empty. So with this wiring, a scene still on after Node-RED restarts ends straight away, by: \"vacant\" , if nobody is in the room. Why the flow, not the scene: whether a press or a vacancy ends a scene depends on the room. A press that should end a bath scene might, in another room, just be someone dimming a light, and a vacancy ends a cleaning scene but not a film. The scene only knows how to hold its lights and hand them back; your wiring says what ends it. The example flow shows both, with injects standing in for the switch policy and occupancy fusion."
 },
 {
  "title": "Scenes",
  "section": "What happens when it ends",
  "description": "Each room gives each light back what it was when the scene took it: A light the room was running is the room’s",
  "url": "guide-scenes.html#hand-back",
  "text": "Each room gives each light back what it was when the scene took it: A light the room was running is the room’s again, on or off as it was, in the room’s style as it is now: a bath from 20:00 to 21:30 gets the 21:30 style, not 20:00’s. A light that was off goes off. A light a person had set gets their brightness and colour back, and stays theirs. A light a person changed during the scene is theirs: the scene’s end leaves it alone. Motion lighting resumes when its pause lifts. If the room went vacant during the scene, its vacancy delay starts then, and it switches the lights off as it normally would. Keep each motion policy’s Maximum pause above a minute (10 minutes by default), as the scene renews its pause every minute."
 },
 {
  "title": "Scenes",
  "section": "Two scenes at once",
  "description": "Scenes stack. If Bath starts while Exercise mode holds the same light, Bath takes it; when Bath ends, the ligh",
  "url": "guide-scenes.html#stacking",
  "text": "Scenes stack. If Bath starts while Exercise mode holds the same light, Bath takes it; when Bath ends, the light goes back to what Exercise mode asked for, not to the room. If Exercise mode ends first, the light stays with Bath, and goes back to the room when Bath ends. Lights only one scene holds follow that scene. Each scene pauses motion under its own name, so motion resumes only when both have ended."
 },
 {
  "title": "Scenes",
  "section": "Start and stop it from Home Assistant",
  "description": "Switch publishing on. Give the scene an area, set Publish to MQTT state and Home Assistant discovery , and cho",
  "url": "guide-scenes.html#home-assistant",
  "text": "Switch publishing on. Give the scene an area, set Publish to MQTT state and Home Assistant discovery , and choose its Broker . The scene then publishes its switch and reads its set topic, home/<area>/scene/<name>/set , itself, where <name> is its name in lower case with other characters as _ ( exercise_mode ). Home Assistant then shows a switch for the scene: on while it is on, off once it ends by any route. Switching it off ends the scene “by home-assistant”."
 },
 {
  "title": "Scenes",
  "section": "Restarts and deploys",
  "description": "A scene keeps its state in its node context, which lasts across restarts and full deploys only with a context ",
  "url": "guide-scenes.html#restarts",
  "text": "A scene keeps its state in its node context, which lasts across restarts and full deploys only with a context store (see Install ). With one, a scene that was on is still on, with its timer; if the timer ran out meanwhile, the scene ends as the flows start. Without one, the scene and its rooms both start with nothing saved: the scene is off, and the rooms no longer know it held their lights, so the lights stay as they are until something changes them. Deleting a scene while it is on lets its lights and motion go, when you deploy with “Modified nodes” or “Modified flows”."
 },
 {
  "title": "Wire a cover",
  "description": "Connect a blind, shutter or curtain through the shelly cover adapter node. Then add presets, manual control and a group without losing sight of what the motor actually did.",
  "url": "guide-covers.html",
  "text": "Connect a blind, shutter or curtain through the shelly cover adapter node. Then add presets, manual control and a group without losing sight of what the motor actually did."
 },
 {
  "title": "Wire a cover",
  "section": "Before you wire it",
  "description": "This guide connects a calibrated relay-module cover through the shelly cover node ( home-device-shelly-cover )",
  "url": "guide-covers.html#before",
  "text": "This guide connects a calibrated relay-module cover through the shelly cover node ( home-device-shelly-cover ), an adapter that speaks the device’s own MQTT API. For a Zigbee cover, the zigbee2mqtt cover node is wired the same way: see Wire a zigbee2mqtt cover . The Shelly cover.json and Cover control.json examples ( Import → Examples ) wire each. You need the device’s MQTT topic prefix and a broker connection in Node-RED. Use a compatible generation-2-or-later relay device in cover mode , calibrated on the device first. Enable MQTT and MQTT Control on the device. Keep RPC status notifications enabled so changes are reported. Generic status updates can provide additional full reports. The controller’s positions are 0 = closed and 100 = open . For a motor with no reliable position, use open, close and stop only instead; this position-adapter guide is not that device path. A calibrated Shelly cover also works under an open, close and stop only controller, through the same shelly cover node, which sends the device’s own open and close and reports its end state; an uncalibrated one is refused with not-calibrated , and doesn’t move, as it reports no position."
 },
 {
  "title": "Wire a cover",
  "section": "Wire the command and observation loop",
  "description": "The adapter translates messages. The controller decides whether a move is complete. Keep both directions conne",
  "url": "guide-covers.html#wiring",
  "text": "The adapter translates messages. The controller decides whether a move is complete. Keep both directions connected. broker <prefix>/# ⇄ shelly cover Device reports ↔ neutral messages ⇄ Cover controller Requests and confirmation Reports: the adapter reads them from the broker → controller. Commands: controller output 1 → adapter, which publishes them. The table below names every wire. Two wires From Connect to Why Controller output 1 shelly cover input Pass neutral device commands unchanged. shelly cover output Controller input Feed back observations, availability and command results. Set the adapter’s topic prefix and Broker. Use the prefix configured on your device. Set Cover ID to 0 , or 1 for a device’s second cover. Through its Broker , which it requires, the adapter subscribes to <prefix>/# and publishes the commands itself. Choose a position cover. On the controller, leave Cover as “Takes a position (0 to 100)”. Set Invert positions only if the device reports 0 as open. Nothing to send at startup. The adapter reads the cover each time the broker connects, and the controller re-reads a move that was in progress, so neither trusts old state. A controller that publishes runs its startup on each connect too. Watch state and results. Connect controller output 2 to a Debug node. Output 3 reports whether it is moving. Its MQTT publications go through its Broker. A position echo is not a stopped motor. A move confirms from a stopped report at the target, or a position that stays the same for the settle time. Set Settle time to at least the interval between motor travel reports."
 },
 {
  "title": "Wire a cover",
  "section": "Request a position or preset",
  "description": "Use an Inject node or another policy to send a number, \"open\" , \"close\" , \"stop\" , or a named preset to the co",
  "url": "guide-covers.html#presets",
  "text": "Use an Inject node or another policy to send a number, \"open\" , \"close\" , \"stop\" , or a named preset to the controller. Inject → cover controller · request a position msg.payload = 60; return msg; The default Presets setting is {\"partial\":60} . To use it: Inject → cover controller · use a named preset msg.payload = \"partial\"; return msg; A still cover already at its target is confirmed without sending another move."
 },
 {
  "title": "Wire a cover",
  "section": "Leave a person’s move alone",
  "description": "Mark requests from schedules or automatic policies with respectManual . While a person’s move holds the cover,",
  "url": "guide-covers.html#manual",
  "text": "Mark requests from schedules or automatic policies with respectManual . While a person’s move holds the cover, such a request is refused, not kept for later: the controller’s output 2 reports it failed with the reason manual-hold , and the cover stays where the person put it. The requester asks again when it next wants the cover somewhere (the cover comfort policy does this at the next phase). Automatic request msg.payload = \"partial\"; msg.respectManual = true; return msg; A new request without that flag takes control back. For a wall button that should stop a moving cover, set stopIfMoving : Button request · stop if moving, otherwise open msg.payload = \"open\"; msg.stopIfMoving = true; return msg; Pause motion lighting, not the user’s enable switch. Controller output 3 can feed the motion policy’s pause input, through a change node that sets msg.source = \"pause\" and a distinct msg.owner . Keep the boolean payload. A pause lapses after the motion policy’s Maximum pause (600 seconds by default) unless it is sent again. Never use the area-enabled input for this."
 },
 {
  "title": "Wire a cover",
  "section": "Move several covers as one",
  "description": "Add a cover group . Its default members are [\"left\",\"right\"] . Output 1 is the group result; each following ou",
  "url": "guide-covers.html#groups",
  "text": "Add a cover group . Its default members are [\"left\",\"right\"] . Output 1 is the group result; each following output is a request for the labelled member. Connect the group’s left and right outputs to their respective cover controllers. Connect each controller’s output 2 back to the group input. Send the request to the group. It assigns each member its own request identity. The group reports ready only when every member confirms. If some fail, it reports partial or none-confirmed with individual member details. A silent member becomes no-answer at the answer deadline (default 120 seconds ). Each member keeps its own device connection. A group has no Home Assistant entity; Home Assistant can group the individual cover entities itself. The Cover pair example flow ( Import → Examples ) wires a group to the left and right curtains of a pair, with inject nodes standing in for their reports."
 },
 {
  "title": "Wire a cover",
  "section": "Keep the house comfortable",
  "description": "A cover is the cheapest heating and cooling a house has. The cover comfort policy ( home-cover-comfort-policy ",
  "url": "guide-covers.html#comfort",
  "text": "A cover is the cheapest heating and cooling a house has. The cover comfort policy ( home-cover-comfort-policy ) decides where one cover should be: shut against the sun when the room is hot, open to it when it’s cold, closed at night, and open for light otherwise. Add one per cover; a blind and curtains on one window each get their own. Add a home location with your latitude and longitude: two decimal places are plenty. Add a cover comfort node. Choose its Location , set its Facing (the compass bearing out of the window: 180 for south) and, if trees or a roof hide the low sun, Sun clears at . Choose a house schedule for its wake and bed times, or give it its own. Wire its output to the cover controller’s input, and the controller’s output 2 back into it: that is how it knows where the cover is, and when a person moved it. Send it the room’s temperature as {source: \"room-temperature\", payload: 21.4} , outdoor’s as {source: \"outdoor-temperature\", …} , and the window’s contact: wire a zigbee2mqtt sensor ’s output 3 straight in, or send {source: \"window\", payload: \"open\"} (or \"closed\" , \"unavailable\" , true , false ) from other sensors with a change node. Deploy. A new policy is in a dry run : its status says what it would do and why ( dry run: would move to 20%, shading: sun on the glass, 24.1 °C ) and it moves nothing. Watch it for a few days, then set Mode to On. What it decides, highest first: The window. While the contact reads open, the policy asks for nothing below the Safe position (80% by default), and a window opened with the cover lower raises it. A contact that is unavailable, or hasn’t reported since a start, may be open: the policy asks for nothing below where the cover is (up to the safe position) and raises nothing, so a dead sensor never raises a closed blind, and the status names the sensor. A window that was open must read closed for a minute before the cover goes lower, so a flapping contact can’t drive it. Only the policy’s own moves are limited: your buttons and Home Assistant can still close a cover with the window open. With no contact on a window, untick Window contact . Your move. A button, Home Assistant or a hand on the cover wins until the phase next changes: the morning (the later of sunrise and wake), the evening (the earlier of sunset and bedtime) or bedtime. While the window is open it lasts until the window is shut, so a blind you closed isn’t raised at bedtime. With a window left open all day, one move of yours pauses the policy for that cover, shading included, until the window is shut. Night , from the evening to the morning: the Night position . Hot (the room above the comfort band, or outdoors above it unless the room is cold), with the sun on the glass: the Shade position . Cold , with the sun on the glass: fully open, for its warmth. Otherwise, by day: open, for light. It is kind to battery motors: it moves only when its target changes, temperatures and the sun’s edges have a margin before a decision flips, it waits Between moves (30 minutes) after a move, and stops comfort moves for the day after Moves a day (6), saying so on its status. The window, the night and a new phase are never held back. A temperature older than two hours isn’t used: outdoor stands in for the room’s, and with neither the cover is simply open by day. A passing cloud moves nothing: it follows the sun’s position, not the light. With a Broker and Publish on, Home Assistant gets a Cover comfort switch and a Cover comfort reason sensor showing its status. The switch, like the motion policy’s, isn’t read back from the broker after a restart: a policy switched off stays off across a Node-RED restart only with the recommended file context store (see Set up a file context store ). With memory context it comes back on, in the mode it was saved with. The Cover comfort example flow ( Import → Examples ) wires a policy to a cover controller and a zigbee2mqtt cover, with inject nodes standing in for the temperatures and the window. Every setting: Cover comfort policy ."
 },
 {
  "title": "Wire a cover",
  "section": "Show it in Home Assistant",
  "description": "A cover controller can publish its cover to Home Assistant, which then shows it and moves it through the contr",
  "url": "guide-covers.html#home-assistant",
  "text": "A cover controller can publish its cover to Home Assistant, which then shows it and moves it through the controller, never the device directly. On the controller: Set Publish to MQTT state and Home Assistant discovery (or MQTT state only). Set its Area and Name in topics. Its topics are home/<area>/cover/<name>/… : the state, the position for a position cover, and the set and position/set topics Home Assistant sends to. Choose its Broker. It publishes and reads its set topics itself, through its Broker, which publishing needs. See Home Assistant for the entities and topics."
 },
 {
  "title": "Wire a cover",
  "section": "Check the result",
  "description": "Read the outcome What you see What it means Moving, then ready Fresh reports confirm the cover has stopped at ",
  "url": "guide-covers.html#check",
  "text": "Read the outcome What you see What it means Moving, then ready Fresh reports confirm the cover has stopped at its target. not-calibrated / position-unknown The device cannot provide a usable position. Calibrate it or restore its position knowledge; do not invent a reading. unavailable The device is offline. No device command is sent; it is read again when it returns. For output messages, optional Home Assistant discovery and timing defaults, open the cover controller reference . Sources: cover controller, cover group and shelly cover editor help."
 },
 {
  "title": "Run a home theatre",
  "description": "Wire the theatre state contract, the theatre activity controller and the five equipment controllers, then request, check and recover activities.",
  "url": "home-theatre.html",
  "text": "One request, such as “tv” or “off”, drives the display, receiver, media source, room lights and TV backlight together. Each device keeps one owner, and the activity is ready only when every required device has been seen doing what was asked."
 },
 {
  "title": "Run a home theatre",
  "section": "Before you wire it",
  "description": "A home theatre is built from seven nodes, plus a device node for each device they reach. Two coordinate the ac",
  "url": "home-theatre.html#before",
  "text": "A home theatre is built from seven nodes, plus a device node for each device they reach. Two coordinate the activity, and five each own one kind of device: The theatre nodes Name on the canvas Type Owns theatre state contract home-theatre-state-contract Turns MQTT activity requests into activity intents, and publishes the activity controller’s state as retained MQTT topics, with optional Home Assistant discovery. theatre activity home-theatre-activity-controller The latest request’s activity: plans each target, collects its evidence and decides when the activity is ready, waiting or failed. display mode home-theatre-display-controller The TV, the projector and the projector screen, for the off , tv and projector modes. AVR controller home-theatre-avr-controller The receiver’s power, main zone, source and bounded volume. source capability controller home-theatre-source-controller Whether a media source is available, active, running an application or playing. TV backlighting home-theatre-backlighting-controller The TV backlight’s power. activity lighting home-theatre-lighting-controller The activity’s style for room lights that are already on, through a room lighting controller . A broker connection in Node-RED, for the request topic and the retained state. A device node, or your own transport, for each device: the TV: sony bravia ; the projector screen: a cover node, such as shelly cover ; the projector’s power reading: shelly power or zigbee2mqtt power ; the projector’s power button: broadlink ir (an RM4 mini), or your own IR transport; the TV backlight: any light node with a Target , such as wled or a zigbee2mqtt light strip, which the backlighting controller drives as a light (its Target ). A backlight isn’t a room light: don’t add it to a room’s Targets, or the two would fight over it (a room that sees it says so); the receiver: a denon avr node (it connects to the receiver itself); the media source: your own adapter. The display controller reaches the TV, the screen and the projector’s power meter through the device nodes on its device output (its second), each wired back into it, and sends the projector’s set_power on the same output to the broadlink ir node. A room lighting controller for the lights the activity styles. See Light a room . Home Assistant is optional. It can show the activity and request one, through the MQTT topics; it is never the path to a device."
 },
 {
  "title": "Run a home theatre",
  "section": "How the pieces divide the work",
  "description": "The activity controller sends each target what it should end up as, never how to get there. Each equipment con",
  "url": "home-theatre.html#targets",
  "text": "The activity controller sends each target what it should end up as, never how to get there. Each equipment controller keeps its own sequencing, transport, retries and confirmation, and reports back what it observed. Stale work is inert Every request gets a generation number. Timers, results and observations carry it, and one from an older request cannot change or complete a newer one. Readiness is observed A required target counts only with a fresh report from its device. A command that was sent, or acknowledged, is not a confirmation. Manual control is kept A change made by hand becomes a manual override. No controller fights it; the next request takes over again, or the device going back as wanted. Volume has one owner The receiver controller bounds, sends and confirms volume requests, then lets go, so a later change by hand becomes the new baseline."
 },
 {
  "title": "Run a home theatre",
  "section": "Wire the whole set",
  "description": "Requests flow down from the state contract to the equipment controllers. Evidence flows back up from each cont",
  "url": "home-theatre.html#wiring",
  "text": "Requests flow down from the state contract to the equipment controllers. Evidence flows back up from each controller’s state output (output 2; the display controller’s output 1) to the activity controller, whose state goes back to the contract for publishing. Its Broker home/<area>/theatre/request → theatre state contract Request → intent ⇄ theatre activity Plans and aggregates → switch + change Route by target Equipment controllers display · avr · source · lighting · backlighting → Device nodes or your transports Output 1 (display: output 2) → Devices Observed state back in Each equipment controller’s state output (the display controller’s output 1, the others’ output 2) goes straight back to the activity controller. The contract reads requests and publishes its state through its Broker. Connections for the whole theatre From Connect to Why State contract Broker setting Node-RED’s MQTT broker node No wire: it reads activity requests on home/<area>/theatre/request (retained ones are ignored) and publishes its retained state, availability and, if chosen, Home Assistant discovery. Required: without one it is an invalid configuration. State contract output 1 Activity controller input Activity intents, each with a new generation. Activity controller output 1 Switch node on msg.theatreCommand.target One command per target. See route commands by target . Activity controller output 2 State contract input Activity events and the complete state snapshot to publish. Each change node Its equipment controller’s input The command, moved onto the property that controller reads. Each equipment controller’s output 1 (the display controller’s output 2) Its device node Commands for the device. The AVR controller’s output 1 goes to a denon avr node, wired back into it. Activity lighting’s output 1 goes to the room lighting controller. The display controller’s devices, the projector’s set_power included, are on its device output, output 2. Room lighting controller output 1 Each light’s adapter (a zigbee2mqtt light ) The light commands; each adapter publishes them through its Broker, and its output goes back into the room. Room lighting controller output 2 Activity lighting input Each light’s reading with whether a person set it, so activity lighting can confirm its lights. Each equipment controller’s output 2 (the display controller’s output 1) Activity controller input Target state as msg.theatre . The controller’s own events on the same wire are ignored by the activity controller. Your device readings Their equipment controller’s input Observations. A controller confirms only from these. Display controller output 2 The device nodes: sony bravia, the screen’s cover node, a power meter node, and a broadlink ir node The TV’s and the screen’s commands, the projector’s reading requests, each of those device nodes wired back into the controller, and the projector’s set_power for the broadlink ir node. See projector power . AVR controller Broker setting Node-RED’s MQTT broker node Optional receiver state and Home Assistant discovery, when it publishes; needed then. No wire. After a deploy, send the display controller msg.display = {kind: \"startup\"} , so it reads its devices again rather than trusting saved state; the AVR controller does the same with msg.avr = {kind: \"startup\"} , which, with a Broker, it already runs as the broker first connects. The state contract announces itself once the flows start, and again at msg.theatreStateContract = {kind: \"startup\"} . Send the activity controller msg.theatre = {kind: \"startup\"} once after each deploy (an inject with Inject once after ), so it re-confirms a saved activity or, with nothing saved, recovers it from the devices. Set the state contract’s Area . With Base topic empty it is required, because it makes the default base topic home/<area>/theatre ; a contract saved before node IDs with discovery on needs it too. Otherwise it is optional. The contract in the imported Home theatre activity.json example has no area, so it shows invalid configuration until you set one; then publish requests on home/<area>/theatre/request with that area."
 },
 {
  "title": "Run a home theatre",
  "section": "Route commands by target",
  "description": "The activity controller sends msg.theatreCommand = {target, kind, requestId, generation, …} , with kind intent",
  "url": "home-theatre.html#routing",
  "text": "The activity controller sends msg.theatreCommand = {target, kind, requestId, generation, …} , with kind intent for a new request or refresh to re-confirm, and the activity’s wanted values for that target. Your flow delivers each one to the matching controller: one switch node on msg.theatreCommand.target with five outputs, and a change node per target that moves msg.theatreCommand to the controller’s property. Where each target command goes target Move to Controller Wanted values display msg.display display mode mode : off , tv or projector avr msg.avr AVR controller power ( on or standby ) and an optional source source msg.sourceCapability source capability controller action ( activate or deactivate ), sourceId and readiness lighting msg.activityLighting activity lighting profile : a profile name on the activity lighting node backlighting msg.backlighting TV backlighting power : on or off In the switch node, set the property to msg.theatreCommand.target and add one == rule per target. In each change node, use Move from msg.theatreCommand to the property in the table."
 },
 {
  "title": "Run a home theatre",
  "section": "Describe the activities",
  "description": "Two settings name the activities, and they must agree. The state contract’s Activities JSON lists the names it",
  "url": "home-theatre.html#activities",
  "text": "Two settings name the activities, and they must agree. The state contract’s Activities JSON lists the names it accepts, such as [\"off\",\"tv\"] . The activity controller’s Profiles JSON gives each of them every target’s wanted values. Profile names start with a lower-case letter, followed by lower-case letters, digits, _ or - . theatre activity · Profiles JSON { \"off\": { \"display\": {\"mode\": \"off\"}, \"avr\": {\"power\": \"standby\"}, \"source\": {\"action\": \"deactivate\", \"readiness\": \"optional\"}, \"lighting\": {\"profile\": \"off\"}, \"backlighting\": {\"power\": \"off\"} }, \"tv\": { \"display\": {\"mode\": \"tv\"}, \"avr\": {\"power\": \"on\", \"source\": \"shield\"}, \"source\": {\"action\": \"activate\", \"sourceId\": \"streamer\", \"readiness\": \"required\"}, \"lighting\": {\"profile\": \"tv\"}, \"backlighting\": {\"power\": \"on\"} } } Every profile names all five targets. A profile that leaves one out is an invalid configuration. The source’s readiness decides whether it is waited for. required holds the activity at waiting_for_source until the source is confirmed; optional lets the activity be ready without it. An activate needs a sourceId ; a deactivate without one acts on the previous activity’s source. Names on the other nodes must exist. The AVR’s source is a key in the AVR controller’s Sources (by default {\"shield\":\"SAT/CBL\",\"playstation\":\"GAME\"} ), the sourceId a key in the source controller’s Source capabilities , and the lighting profile a key in the activity lighting node’s Profiles JSON . The activity lighting node’s profiles give targets and values in the package’s own units, for example {\"off\": {\"targets\": [], \"values\": {}}, \"tv\": {\"targets\": [\"main\"], \"values\": {\"brightnessPct\": 25, \"colorTempKelvin\": 2500}}} . It styles only lights that are already on and not manually owned. When it lets go of a light (the activity ends, or a new profile no longer names it), the room lighting controller gives the light back what it was before the activity took it, so it stays on, in the room’s style as it is now. A light a person changed during the activity, which a newer request then took back, gets that person’s values back instead and stays theirs. See owners stack ."
 },
 {
  "title": "Run a home theatre",
  "section": "Request an activity",
  "description": "Publish a non-retained request on home/<area>/theatre/request , with a new request ID and one of the configure",
  "url": "home-theatre.html#request",
  "text": "Publish a non-retained request on home/<area>/theatre/request , with a new request ID and one of the configured activities. The request ID starts with a letter or digit and continues with letters, digits, . , _ , : or - , up to 128 characters. Inject → theatre state contract · request the tv activity msg.topic = \"home/<area>/theatre/request\"; msg.payload = {requestId: \"example-request-1\", activity: \"tv\"}; return msg; A new request ID is a new request. The contract gives it the next generation, and the newest request wins: the activity in hand is reported superseded . The latest request again is a duplicate. Sent again with the same request ID, it is passed on unchanged and starts nothing new. Only the latest request is compared: an older request ID sent again is a new request. Reusing the latest request ID for a different activity is an error. An invalid request is an error on the message. An unknown activity or a malformed request ID is reported against the message, where a Catch node can see it. With Publish set to MQTT state and Home Assistant discovery , the contract adds a Requested activity selector that publishes the same request with a request ID of its own. The topics and payloads are listed in the Theatre MQTT contract ."
 },
 {
  "title": "Run a home theatre",
  "section": "How an activity completes",
  "description": "The activity controller moves through these phases, shown in its node status as <activity>: <phase> : preparin",
  "url": "home-theatre.html#complete",
  "text": "The activity controller moves through these phases, shown in its node status as <activity>: <phase> : preparing The request is accepted, earlier target evidence is cleared, and one intent goes to every target. transitioning A required target is changing its device. confirming A required target has not yet reported fresh evidence, or is confirming what it observed. waiting_for_source Every required device is ready, but a source with readiness: \"required\" is not yet confirmed. This is expected waiting, not a failure. ready The display, receiver and backlight each reported ready within Freshness ms (default 30000 ), and so did the source if it is required. Room lighting is optional: a light that is not confirmed (or, with no reading at all by activity lighting’s confirmation timeout, unobserved ), or a source with readiness: \"optional\" that is not, leaves the activity ready with availability degraded and the target listed as degraded, rather than holding it back. Once ready, the activity controller sends each settled target a refresh at half the freshness window, and each controller answers it from fresh readings. A target that stops answering is asked up to three times, then shown as degraded with reason no-response ; it does not undo a ready activity, and it is asked again once per freshness window. A target that has sent nothing at all for the request in hand is asked the same way once the request is half a freshness window old, so a silent target is never waited on for ever: a required one fails the activity with no-response , an optional one shows as degraded. Each equipment controller’s state output · target state msg.theatre = {kind: \"target_state\", target: \"avr\", requestId, generation, status: \"ready\", observedAt: \"2026-01-01T20:00:01.000Z\"};"
 },
 {
  "title": "Run a home theatre",
  "section": "How an activity fails",
  "description": "A required target (display, receiver or backlight) that reports failed or unavailable fails the whole activity",
  "url": "home-theatre.html#fail",
  "text": "A required target (display, receiver or backlight) that reports failed or unavailable fails the whole activity: the phase becomes failed , the current activity unknown , and the status shows <activity>: <reason> . The failure names the target, the operation and the reason the target gave, or unavailable or target-failed when it gave none. Common failure and rejection reasons Reason From What it means no-reading display mode A device didn’t report within Query timeout milliseconds , after Maximum idempotent attempts . The failure names the device. not-calibrated display mode The screen isn’t calibrated: it can’t be read or moved. Calibrate it in the Shelly app; a Shelly calibrates only on a channel that meters power. Its shelly cover node’s status says so too. screen-not-calibrated display mode A Screen viewing position is set, but the screen reports no position, even once closed. Calibrate it, or clear the setting. See the screen viewing position . no-response theatre activity A target never answered the activity controller’s refreshes before the activity first completed, including one that sent nothing at all for the request. stale-generation , request-conflict , generation-conflict theatre activity A request was rejected : it was older than the one in hand, or reused its request ID or generation for something else. A failed activity stays failed until the next request. Fix the cause, then request the activity again with a new request ID."
 },
 {
  "title": "Run a home theatre",
  "section": "Manual overrides and recovery",
  "description": "When someone changes the display, receiver, source, backlight or a room light the activity holds by hand after",
  "url": "home-theatre.html#manual",
  "text": "When someone changes the display, receiver, source, backlight or a room light the activity holds by hand after an activity is ready, that controller reports a manual override instead of sending a correcting command. The activity controller’s phase becomes manual_override , with availability degraded . A newer request takes over again, and so does the device going back to what the activity wants: the receiver and the backlight then report ready. A source the activity marks optional, such as a media player left awake under off, never makes it someone else’s: it shows as degraded. Restart with saved state. Node-RED keeps a node’s state across a restart only with a context store configured; see Set up a file context store . A controller then re-reads its devices rather than replaying old commands. Restart with nothing saved. Send the activity controller msg.theatre = {kind: \"startup\"} once after each deploy (an inject with Inject once after ), so it re-confirms a saved activity or, with nothing saved, recovers it from the devices. The activity controller has no activity: its phase is idle and its current activity unknown , and nothing is commanded until the next request, so a redeploy never switches a running activity off. A msg.theatre = {kind: \"startup\"} puts it in recovering and sends every target a refresh with no request. The display, AVR, source and backlighting controllers answer it with what their devices show, and when that matches exactly one activity, the theatre adopts it (event recovery_adopted ), ready, with nothing commanded. A device that can’t be asked, such as a backlight that only reports when it changes, needn’t answer: once the refreshes run out (about one and a half freshness windows), the theatre adopts from the ones that did, as long as the display and the receiver are among them, and shows the silent one as unobserved until it reports. A WLED backlight is one: set the wled node’s Host , and it reads WLED’s state over HTTP when it has no report, so it answers too. When the answers match none, or more than one, or the display or the receiver doesn’t answer, it returns to idle and unknown (event recovery_unknown ): send a request to take over again. A target that restarted alone. It takes the activity’s wanted values from the next refresh and only reads its device: ready if the device already matches, or a manual override with reason adopted-mismatch if it doesn’t, sending nothing until the next request."
 },
 {
  "title": "Run a home theatre",
  "section": "Ask the receiver for a volume",
  "description": "Send volume requests to the AVR controller rather than receiver commands. Volume is in dB: valueDb is the leve",
  "url": "home-theatre.html#volume",
  "text": "Send volume requests to the AVR controller rather than receiver commands. Volume is in dB: valueDb is the level for absolute , or the change for relative . Inject → AVR controller · one step louder msg.avr = {kind: \"volume\", requestId: \"volume-control-1\", mode: \"relative\", valueDb: 1}; return msg; dB and the receiver’s 0-98. The controller works in dB; its denon avr node converts for the receiver: on its 0-98 scale, 80 is 0 dB, so the range is -80 to +18 dB in half steps. A reading of MV30 is -50 dB. Bounds. Every request is held within Minimum volume (dB) and Maximum volume (dB) (defaults -80 and -20 ). Rapid requests add up. A relative request starts from the fresh observed volume, or from the target still pending. Two quick +1 dB steps from -50 dB send -49 dB, then -48 dB. Confirmed, then released. A fresh receiver reading confirms the request ( volume_ready ), and the controller lets go: a later change at the receiver is reported as volume_external and becomes the new baseline, not corrected. A request needs valueDb. A request without a valueDb number is answered volume_rejected with reason invalid-volume-value . A refused volume request is warned in the log once per deploy, with its reason. A node with bounds only in the receiver’s 0-98 ( minVolume , maxVolume ) and no dB bounds is an invalid configuration: set its dB bounds. Activities own power and source, not volume. A volume request waits while an activity is switching the receiver’s power or source, and is rejected with receiver-not-ready while the receiver is off. One still pending at a restart is reported volume_failed with reason restart . With Publish set to MQTT state and Home Assistant discovery , Home Assistant gets a volume number in dB. Its sets arrive on home/<area>/receiver/volume/set , and the AVR controller reads them itself, through its Broker . Sets within 0.3 seconds of each other are settled to the last, which becomes an ordinary absolute request."
 },
 {
  "title": "Run a home theatre",
  "section": "Report projector power from a meter",
  "description": "The display controller needs a fresh projector power reading at every request and while it confirms a change. ",
  "url": "home-theatre.html#projector-power",
  "text": "The display controller needs a fresh projector power reading at every request and while it confirms a change. Wire a power meter node ( shelly power or zigbee2mqtt power ) from its device output and back, or report the power from your own flow: Your meter → display mode controller msg.display = {kind: \"observed\", device: \"projector\", watts: 140}; // or, from an adapter that knows the lamp state: msg.display = {kind: \"observed\", device: \"projector\", power: \"on\"}; Watts are read against two thresholds. Projector on watts (default 20 ) and Projector standby watts (default 10 ). Between them, the lamp keeps its last settled state while it warms or cools. Power is lower case. \"on\" , \"standby\" or \"transitioning\" . A smart plug’s own ON and OFF are the socket, not the lamp: send its watts instead. observedAt and source are optional. Its device output (output 2) carries the device commands. The TV’s and the screen’s commands, the projector’s reading requests ( msg.payload = \"query\" with msg.power = {kind: \"read\"} ), and the projector’s set_power , for a broadlink ir node. Wire it to the device nodes (sony bravia, the screen’s cover node, and a power meter node: zigbee2mqtt power or shelly power, which answers msg.power = {kind: \"read\"} ), each wired back into the controller. The controller connects to no device itself. No reading fails the request. A device that hasn’t reported is asked again, up to Maximum idempotent attempts (default 2 ) in all, then the request fails with reason no-reading . Keep each device node’s own timeout below the query timeout. The projector itself is switched by its device node: the controller sends msg.display_command = {device: \"projector\", operation: \"set_power\", power: \"on\" | \"standby\"} on its device output when the power reading differs from what the mode needs, and a broadlink ir node presses the projector’s button, with a confirm press after its Confirm press after for a projector that asks to confirm switching off."
 },
 {
  "title": "Run a home theatre",
  "section": "Set the screen viewing position",
  "description": "For projector mode, the display controller opens the screen, through the screen’s cover node on its device out",
  "url": "home-theatre.html#screen",
  "text": "For projector mode, the display controller opens the screen, through the screen’s cover node on its device output, after the projector has warmed up. Wire a shelly cover node, with MQTT turned on on the Shelly, from its device output and back. Switching between TV and projector is make before break, so a playing source keeps a picture. Empty (the default for a new node). The screen’s own open command, confirmed when the screen reports itself fully open. A position above 0, up to 100. The percentage of its travel to open to, confirmed within Screen position tolerance (default 2 ). The screen must be calibrated, whether or not a position is set: a screen that isn’t fails every request with reason not-calibrated , and its shelly cover node’s status says not calibrated: calibrate it in the Shelly app; that needs power metering . A Shelly calibrates only on a channel that meters power, so a screen on an unmetered channel can’t be driven. Other modes close it. With the screen’s own close, which runs to the end and restores a position the screen has lost. A node saved with a position keeps it."
 },
 {
  "title": "Run a home theatre",
  "section": "Check the result",
  "description": "Wire Debug nodes to the activity controller’s output 2 and to each equipment controller’s state output (the di",
  "url": "home-theatre.html#check",
  "text": "Wire Debug nodes to the activity controller’s output 2 and to each equipment controller’s state output (the display controller’s output 1, the others’ output 2), then watch the node statuses. Read the outcome What you see What it means Activity status tv: ready Every required target confirmed the activity from fresh readings. Activity status tv: confirming that doesn’t move on A required target isn’t reporting. After half a freshness window it is refreshed; if it still doesn’t answer, the activity fails with no-response . Check that its state output is wired back to the activity controller and that its device readings reach it. Activity status tv: waiting_for_source The source hasn’t confirmed the readiness its capabilities ask for. Check the source adapter’s observations. Activity status tv: <reason> in red The activity failed. See how an activity fails . Activity status none: recovering After its startup with nothing saved, it is waiting for the targets’ answers to its recovery probe. Activity status none: idle No request since start, or the activity couldn’t be recovered. Send a request. State contract status tv · 1 The last request’s activity and generation. waiting for state means nothing has arrived yet. A controller shows invalid configuration A required setting is missing: the contract’s area, or the sony bravia node’s host and pre-shared key, or the screen’s cover node’s settings. The activity waits for that target. Importable examples are in the package’s examples folder ( Import → Examples in the editor): Home theatre activity.json wires the whole set with the switch and change nodes and Debug nodes in place of transports, and Home theatre equipment.json drives each equipment controller on its own from injects. The retained topics are in the Theatre MQTT contract ; see also Theatre activities above and the receiver’s volume . Sources: the 6.0.0 release notes; editor help of the seven theatre nodes; lib/theatre-activity-controller.ts, lib/theatre-profiles.ts, lib/theatre-refresh.ts, lib/theatre-requests.ts; the Home theatre activity and Home theatre equipment example flows; contract examples theatre-activity, volume-ownership and source-readiness."
 },
 {
  "title": "Use Home Assistant as the panel",
  "description": "Show the nodes’ state in Home Assistant and let its controls send requests back over MQTT. The nodes still command and observe the devices themselves; Home Assistant only sees and asks.",
  "url": "guide-home-assistant.html",
  "text": "Show the nodes’ state in Home Assistant and let its controls send requests back over MQTT. The nodes still command and observe the devices themselves; Home Assistant only sees and asks."
 },
 {
  "title": "Use Home Assistant as the panel",
  "section": "Before you wire it",
  "description": "Home Assistant is optional. A node that publishes sends its state over MQTT and, with discovery on, announces ",
  "url": "guide-home-assistant.html#before",
  "text": "Home Assistant is optional. A node that publishes sends its state over MQTT and, with discovery on, announces its entities to Home Assistant. A control used in Home Assistant comes back to the node as an MQTT request on a /set topic, and the node carries it out like any other request. The devices are still commanded and observed directly, by the nodes, never through Home Assistant. Publishing is opt-in, per node. Each publishing node has one Publish setting: Don’t publish , MQTT state (plain MQTT: its state and availability as retained topics, which any system can read) or MQTT state and Home Assistant discovery (that, and entities announced to Home Assistant, which read those same topics). A new node starts with Don’t publish, and a node with no Publish set publishes nothing. A node that has the older Publish state over MQTT or Home Assistant discovery setting switched on and no Publish is an invalid configuration: open it, choose Publish, and deploy. The house schedule MQTT node and the theatre state contract always publish state: with no Publish set, they read their discovery setting. Choose a Broker. With a Broker (Node-RED’s MQTT broker node), a publishing node publishes and reads its set topics itself: it runs its startup each time the broker connects, reconnects included (its announcement, and whatever else its startup does: a room asks its lights for readings, a cover controller reads its cover; the circadian lighting policy and the scene run their start as the flows start, never waiting on MQTT, so their connects only announce), and announces again each time Home Assistant comes back ( online on <prefix>/status ), so they come back by themselves. A node set to publish without its Broker keeps running its job but publishes nothing and reads no set topics: it warns once per deploy and shows not publishing: choose a Broker on its status. No MQTT out, MQTT in or Status node goes around it; one still wired in isn’t acted on, and the node says so. Opening and saving a node offers the first broker in your flows: open each publishing node once to choose it. The device adapters require a Broker too, for their devices’ own topics. The theatre state contract always publishes its retained state, so its Publish is MQTT state (a new node) or MQTT state and Home Assistant discovery . The house schedule MQTT node exists to publish, so its Publish is MQTT state or MQTT state and Home Assistant discovery , the latter when you add it from the palette. Give it an area. A node that publishes usually needs an Area , because its topics and IDs are named after it; without one the editor marks it invalid. The theatre state contract is the exception: with discovery off and a Base topic set, its area is optional. A room lighting controller with no area still controls its lights, but only with Publish set to Don’t publish or not set; otherwise it fails as an invalid configuration. Topics and IDs use the area in lowercase, with each run of spaces or other characters (anything but letters, digits, _ and - ) as _ . An area called “Upstairs Landing” publishes under home/upstairs_landing/… ; “living-room” is unchanged. Names shown in Home Assistant keep the area as you typed it. Keep state across restarts. A node remembers what it published in its node context. With a file context store that record survives deploys and restarts, so old topics can be cleared reliably."
 },
 {
  "title": "Use Home Assistant as the panel",
  "section": "Pick a broker",
  "description": "Choose each publishing node’s Broker : it publishes its state, availability and discovery, and reads the /set ",
  "url": "guide-home-assistant.html#wiring",
  "text": "Choose each publishing node’s Broker : it publishes its state, availability and discovery, and reads the /set topics Home Assistant’s controls publish to, itself, with no wires. Publishing node Carries out requests, publishes state ⇄ Its Broker State, availability, discovery out · /set requests in The node still commands its devices directly, never through Home Assistant MQTT broker Home Assistant reads discovery and state · its controls publish to /set No wires: the node publishes and reads its set topics itself, through its Broker. The table below names each node’s outputs and the set topics it reads. Ports per publishing node Node Its outputs Set topics it reads room lighting controller ( home-lighting-room-controller ) Output 1 carries its light commands, output 2 its readings. None: it has no controls in Home Assistant. circadian lighting policy ( home-lighting-circadian-policy ) Output 1 is its style, for the rooms. home/<area>/+/set covers circadian, sleep, wake time and bed time. theatre state contract ( home-theatre-state-contract ) Output 1 carries activity requests to the activity controller. <base>/request , by default home/<area>/theatre/request . occupancy fusion ( home-lighting-occupancy ) Output 1 feeds the motion policy. None: the occupancy sensor is read-only. motion policy ( home-lighting-motion-policy ) Output 1 carries lighting intents. home/<area>/motion/+/set AVR controller ( home-theatre-avr-controller ) Output 1 carries receiver commands, output 2 state and results. home/<area>/receiver/volume/set cover controller ( home-cover-controller ) Output 1 carries device commands, output 2 state and results, output 3 whether it is moving. home/<area>/cover/<name>/set and, for a position cover, …/position/set house schedule MQTT ( home-house-schedule-mqtt ) None. home/<name>/schedule/wake-time/set and …/bed-time/set scene ( home-lighting-scene ) Output 1 is its lighting, output 2 its motion pauses. home/<area>/scene/<name>/set A room’s light commands leave through each light’s adapter. A light’s control sensor shows its availability as an attribute once its adapter reports it. For the cover controller, <name> is its Name in topics , which has no default: give each cover in a room its own. For the house schedule MQTT node, <name> is the house schedule’s Name , house by default. Use one house schedule MQTT node per schedule: two would share the same topics and entities."
 },
 {
  "title": "Use Home Assistant as the panel",
  "section": "Which nodes offer which entities",
  "description": "With discovery on, each node announces its own entities, grouped under one Home Assistant device per node. Ent",
  "url": "guide-home-assistant.html#entities",
  "text": "With discovery on, each node announces its own entities, grouped under one Home Assistant device per node. Entities per node Node Entities in Home Assistant State topics room lighting controller A diagnostic sensor per light showing its control state, with the owner as an attribute. home/<area>/lighting/<target>/control circadian lighting policy A circadian switch, a sleep switch, and with its own times, wake and bed time entities (in the device’s configuration). home/<area>/circadian/state , …/sleep/state , …/wake-time/state , …/bed-time/state theatre state contract A Requested activity selector; Current activity and Phase sensors (the transition is the Phase sensor’s attributes); diagnostic Readiness, Failure, Transition latency, Operational SLO and Operational SLO breach entities; a health sensor per target. Under <base> : desired , current , phase , transition , failure , readiness , metrics , slo , health/<target> occupancy fusion An occupancy binary sensor. home/<area>/occupancy/state , retained ON or OFF motion policy A motion lighting switch and a vacancy delay number (in the device’s configuration). home/<area>/motion/enabled/state , …/delay/state in seconds AVR controller Power and source sensors, and a volume number in dB between Minimum volume and Maximum volume . home/<area>/receiver/power/state , …/source/state , …/volume/state cover controller A cover entity, named after its Name in topics , with open, close and stop; a position cover also gets set position and its reported position. home/<area>/cover/<name>/state and, for a position cover, …/position house schedule MQTT Wake and bed time entities, named after the schedule. home/<name>/schedule/wake-time/state , …/bed-time/state cover group ( home-cover-group ) None. Home Assistant can group the cover entities itself. None scene A switch: on while the scene is active; switching it on starts the scene, off ends it. home/<area>/scene/<name>/state ( ON or OFF ) A circadian lighting policy that follows a house schedule (its Schedule setting) has no wake and bed time entities of its own; they are cleared, and the house schedule MQTT node offers the shared times instead. The motion lighting switch shows and sets this node’s enable, its only one."
 },
 {
  "title": "Use Home Assistant as the panel",
  "section": "What Home Assistant sends",
  "description": "Home Assistant’s controls publish to the node’s /set topics. The node treats each one as a request: bounded, s",
  "url": "guide-home-assistant.html#requests",
  "text": "Home Assistant’s controls publish to the node’s /set topics. The node treats each one as a request: bounded, sent to the device by the node and confirmed from what the device reports. Nothing reaches the device from Home Assistant directly. You can test a set topic without Home Assistant. This Inject node, wired into a circadian lighting policy whose area is “Study”, does what the circadian switch does: Inject → circadian lighting policy · switch circadian lighting on msg.topic = \"home/study/circadian/set\"; msg.payload = \"ON\"; return msg; Circadian lighting policy: ON or OFF on circadian and sleep; a time ( HH:MM or HH:MM:SS ) on wake time and bed time. A time set this way lasts until you deploy the node with a different Wake time or Bed time . Set topics are read only while it publishes and the area is set; retained messages are ignored. Theatre state contract: the activity selector sends a request with its own request ID to <base>/request , like any other activity request. Retained requests are inert. Motion policy: ON / OFF on …/enabled/set and a delay of 0 to 86400 seconds on …/delay/set , as its area-enabled ( true or false from a flow) and delay inputs do. AVR controller: a volume in dB on …/volume/set . Sets within 0.3 seconds of each other are settled to the last, which becomes an ordinary absolute volume request. It waits for a power or source change in progress and is rejected with receiver-not-ready while the receiver is off. Cover controller: OPEN , CLOSE or STOP on …/set , and, for a position cover, a position on …/position/set , carried out and confirmed like any other request. House schedule MQTT: a time on the wake or bed time set topic changes the schedule for every circadian lighting policy that follows it. Retained messages are ignored; anything else that isn’t a time is said: a warning once per deploy and set not a time on its status. Alert hub: its Acknowledge all button sends all on …/alerts/acknowledge/set ; any other text there acknowledges the alert with that id. Acknowledging stops repeats; the alert stays active until it clears. Retained messages are ignored."
 },
 {
  "title": "Use Home Assistant as the panel",
  "section": "Discovery prefix and entity names",
  "description": "Each node with discovery has a Discovery prefix setting, homeassistant by default, as in Home Assistant. Chang",
  "url": "guide-home-assistant.html#discovery",
  "text": "Each node with discovery has a Discovery prefix setting, homeassistant by default, as in Home Assistant. Change it only if you changed the prefix in Home Assistant’s MQTT settings. Every discovery entry names this package and its version as its origin. How IDs are named Node Device, unique IDs and discovery topics Room lighting controller or theatre state contract added from the palette Named after its Node-RED node ID ( nrha_<node id>… ), so renaming its area or display name updates the same entities. Room lighting controller or theatre state contract saved before node IDs Named after the area, exactly as before, so nothing changes for it in Home Assistant. Occupancy fusion, motion policy, circadian lighting policy, AVR controller, cover controller, scene, alert hub Named after the node ID. House schedule MQTT Named after the house schedule, not this node, so a replacement node keeps the same entities. Either way, the entity ID Home Assistant first gives an entity comes from the area, with - as _ . Importing or pasting a node keeps its saved settings, including its ID scheme and publishing, so an older node restored from a backup keeps its area-named entities. Only a node added from the palette starts as new. A theatre state contract added since node IDs suggests its Area to Home Assistant for its device, and Home Assistant creates an area of that name if none exists. With no area, its entity IDs come from its Display name and no area is suggested. One saved before node IDs needs an area for discovery."
 },
 {
  "title": "Use Home Assistant as the panel",
  "section": "Availability and the startup message",
  "description": "Each publishing node sends a retained online once the flows have started (and again at its startup message) an",
  "url": "guide-home-assistant.html#availability",
  "text": "Each publishing node sends a retained online once the flows have started (and again at its startup message) and offline when it stops. Its Home Assistant entities follow it. With discovery on, it announces those entities at the same moments, just before online . Availability topic and startup message per node Node Availability topic Startup message room lighting controller home/<area>/lighting/availability msg.lighting = {kind: \"startup\"} circadian lighting policy home/<area>/circadian/availability msg.lighting = {kind: \"startup\"} theatre state contract <base>/availability msg.theatreStateContract = {kind: \"startup\"} occupancy fusion home/<area>/occupancy/availability msg.source = \"startup\" motion policy home/<area>/motion/availability msg.source = \"startup\" AVR controller home/<area>/receiver/availability msg.avr = {kind: \"startup\"} cover controller home/<area>/cover/<name>/availability msg.cover = {kind: \"startup\"} house schedule MQTT home/<name>/schedule/availability msg.source = \"startup\" scene home/<area>/scene/<name>/availability msg.scene = {kind: \"startup\"} Choose a Broker, so each node announces once the broker has connected. Node-RED’s MQTT broker node connects after the flows have started, and drops anything it is given before then without a warning. With a Broker, a node announces each time the broker connects, reconnects included, so its announcement gets through. Its first connect is its start and runs its startup, except for the circadian lighting policy and the scene, whose start runs as the flows start, never waiting on MQTT, so their connects only announce; a reconnect never abandons work in flight: the receiver and cover controllers then only republish their state and discovery, keeping a volume change or a move going. A Status node’s “connected” is never a node’s startup: one wired in isn’t acted on, and the node says so. The startup messages below still work when you send them yourself. Set the broker node’s birth, close and will messages. The node’s own online and offline get through only when you deploy the node on its own (“Modified nodes” or “Modified flows”) while the MQTT connection stays up. On a full deploy, a restart or a shutdown, Node-RED closes the broker connection at the same moment and reconnects afterwards. So set the MQTT broker node’s Birth message to online , and its Close message and Will message (which covers crashes) to offline , all retained, on the same topic. With several publishing nodes, the broker can cover one of them. The startup message does more than announce. The AVR controller discards stale observations and queries the receiver; the cover controller reads the cover again rather than trusting old state. Availability is not readiness. The theatre’s readiness ( unknown , available , degraded or unavailable ) is on <base>/readiness , shown as the “Readiness” sensor. <base>/availability carries only online or offline ."
 },
 {
  "title": "Use Home Assistant as the panel",
  "section": "Remove entities",
  "description": "Switch discovery off to remove a node’s entities from Home Assistant at its next start. Delete the node and de",
  "url": "guide-home-assistant.html#removing",
  "text": "Switch discovery off to remove a node’s entities from Home Assistant at its next start. Delete the node and deploy with “Modified nodes” or “Modified flows”: it clears its Home Assistant entities and retained state. A full deploy (the deploy button’s default) closes the broker connection at the same moment, so the clearing never reaches the broker. Disabling a node or its flow keeps its entities, so they come back unchanged when you enable it again. To remove a node’s entities after a full deploy, or the entities of a flow you copied to another Node-RED (the copy’s nodes have new IDs, so new entities), delete the device in Home Assistant: Settings → Devices & services → Devices , open the device, then Delete . Home Assistant then clears its retained discovery entry itself. Once the flows have started, and again at its startup message, a node clears any retained topic it published before and no longer does, for example after an area, base topic, discovery prefix or target change. It remembers what it published in its node context, which lasts across deploys and restarts only with a context store. Without that record, an occupancy, motion, receiver or house schedule MQTT node that publishes state still clears its own Home Assistant entities it no longer publishes, such as after you switch discovery off; it never clears topics another node could publish. Set to Don’t publish , a node talks no MQTT, so it doesn’t clear its old topics at the next start: to remove them, delete the node while it still publishes (with a “Modified nodes” or “Modified flows” deploy), or delete its device in Home Assistant. Moving an area between older room nodes. A node that never gets a startup message keeps clearing its old topics at every start. To move an area from one older room node to another, send the old node a startup message, or delete it."
 },
 {
  "title": "Use Home Assistant as the panel",
  "section": "Check the result",
  "description": "Read the outcome What you see What it means No entities appear Check that Publish is MQTT state and Home Assis",
  "url": "guide-home-assistant.html#check",
  "text": "Read the outcome What you see What it means No entities appear Check that Publish is MQTT state and Home Assistant discovery and the discovery prefix matches Home Assistant’s. The node announces on every connect of its Broker: check the Broker is connected, and that the node isn’t marked invalid. Entities show unavailable after a full deploy or restart The node’s own online could not get through. Set the broker node’s birth, close and will messages on its availability topic. A control in Home Assistant does nothing Check the node’s Broker : it reads its set topics itself, through it, and a set topic sent by wire isn’t acted on (the node’s status says topic by wire not used ). The circadian lighting policy reads them only while it publishes and the area is set. Entities remain after deleting a node It was removed with a full deploy. Delete the device in Home Assistant. A circadian lighting policy has no wake and bed time entities It follows a house schedule. Use the house schedule MQTT node’s entities. To watch what a node publishes, subscribe an MQTT client to its topics, or an MQTT in node wired to a Debug node. Sources: the 4.0.0 and Upgrading from 2.x release notes; Theatre MQTT contract ; the editor help of each publishing node; lib/theatre-ha-discovery.ts and lib/ha-discovery.ts ."
 },
 {
  "title": "Keep a history in InfluxDB",
  "description": "Keep the heating’s readings in InfluxDB 2, so their history survives a Node-RED restart and Grafana can chart them: on-time per day, temperature against setpoint, and the gaps between reports.",
  "url": "guide-history-influxdb.html",
  "text": "Keep the heating’s readings in InfluxDB 2, so their history survives a Node-RED restart and Grafana can chart them: on-time per day, temperature against setpoint, and the gaps between reports."
 },
 {
  "title": "Keep a history in InfluxDB",
  "section": "Before you wire it",
  "description": "The package’s nodes keep only what they need now. For history, send their readings to a time-series database. ",
  "url": "guide-history-influxdb.html#before",
  "text": "The package’s nodes keep only what they need now. For history, send their readings to a time-series database. This guide writes them to InfluxDB 2 with Node-RED’s own nodes, a function node and an http request node, so nothing else needs installing in Node-RED. InfluxDB 2.x, with an organisation, a bucket, and an API token that can write to it (in InfluxDB: Load Data → API Tokens ). A zigbee2mqtt heating node reading your receiver."
 },
 {
  "title": "Keep a history in InfluxDB",
  "section": "Import the example",
  "description": "Open Import → Examples → @avantics/node-red-home-automation → Keep a history in InfluxDB . It wires both outpu",
  "url": "guide-history-influxdb.html#example",
  "text": "Open Import → Examples → @avantics/node-red-home-automation → Keep a history in InfluxDB . It wires both outputs of a zigbee2mqtt heating node into Line protocol , a function node that turns each reading into InfluxDB’s line protocol, then Write to InfluxDB , an http request node, then Say failed writes , which shows a failed write on its status and warns with InfluxDB’s answer. Set the receiver. In the zigbee2mqtt heating node, set the base topic and the receiver’s friendly name, and choose your MQTT broker. Point it at InfluxDB. In Write to InfluxDB , set the URL to your InfluxDB with your organisation and bucket: http://<host>:8086/api/v2/write?org=<org>&bucket=<bucket>&precision=ms . Keep precision=ms : the times are in milliseconds. Give it the token. Set its Authentication to bearer authentication and paste the API token as the token. Node-RED keeps it in the node’s credentials, not in the flow, so it isn’t in an export. Deploy. Line protocol’s status shows the last reading it shaped. A wrong URL or token shows on Say failed writes , with a warning in the debug sidebar. The heating and hot water nodes pass on the same values, one channel each. The example takes them from the zigbee2mqtt heating node because only it passes on a report that changed nothing, which the gaps between reports need. The heating and hot water nodes in the example send their policies’ decisions only, through Policy decisions only , a switch node: set their policies there, or wire your own heating and hot water nodes’ first outputs into that switch."
 },
 {
  "title": "Keep a history in InfluxDB",
  "section": "What it writes",
  "description": "Every point is tagged channel ( heat or water ) and node (the sending node’s msg.topic : the receiver’s friend",
  "url": "guide-history-influxdb.html#points",
  "text": "Every point is tagged channel ( heat or water ) and node (the sending node’s msg.topic : the receiver’s friendly name, or heating and hot-water for a policy’s decision). Times are the reading’s observedAt , or a decision’s at . What’s filtered and grouped by is a tag, a handful of values each, so the number of series stays small; ids, reasons and values are fields. Measurements and fields Measurement Fields When heating temperatureC , setpointC (floats), mode (a string), running ( 1 on, 0 off) Each change of a channel’s readings. A value the receiver doesn’t have is left out, not written as zero. heating_report reported ( 1 ) Every report, changed or not, so the gaps between reports can be queried. heating_availability online ( 1 or 0 ) The receiver going online or offline. heating_command Tags origin ( control , hygiene , frost , node or flow ), ask ( mode , setpoint , boost , hold or endBoost ) and outcome ; fields id , request (in words), reason (why it failed or was refused), requestReason (why it was asked), attempt , observedMode and observedSetpointC (as read back) Each result of a request : sent, sent again, confirmed, failed, superseded or refused. heating_policy Tags policy ( hygiene or frost ) and state (the new one); fields from and reason Each change of a policy’s state, dry run’s would boost included, from the heating and hot water nodes. mode is a field, not a tag. It is the receiver’s state at a moment, read as a value (a Grafana state timeline shows it directly). As a tag, every change of mode would start a new series, splitting the temperature history into pieces. The function works for any of the package’s neutral readings: change its READING line from \"heating\" to the reading’s name in msg . Numbers become floats, true and false become 1 and 0, and text becomes a string field."
 },
 {
  "title": "Keep a history in InfluxDB",
  "section": "Chart it in Grafana",
  "description": "Add InfluxDB to Grafana as a data source with the Flux query language and the same organisation and token. Gra",
  "url": "guide-history-influxdb.html#queries",
  "text": "Add InfluxDB to Grafana as a data source with the Flux query language and the same organisation and token. Grafana sets v.timeRangeStart , v.timeRangeStop and v.windowPeriod from the dashboard. Change \"home\" to your bucket. Hours on per day Each running point lasts until the next one, so each period it was 1 is added up per day (a period that crosses midnight counts towards the day it started). Use a bar chart. Flux · heating and hot water hours on per day import \"contrib/tomhollingworth/events\" from(bucket: \"home\") |> range(start: v.timeRangeStart, stop: v.timeRangeStop) |> filter(fn: (r) => r._measurement == \"heating\" and r._field == \"running\") |> events.duration(unit: 1s, stop: v.timeRangeStop) |> filter(fn: (r) => r._value == 1) |> map(fn: (r) => ({r with _value: float(v: r.duration) / 3600.0})) |> aggregateWindow(every: 1d, fn: sum, createEmpty: false, timeSrc: \"_start\") Temperature against setpoint The heating channel’s room temperature and setpoint, as two lines. Set the panel’s line interpolation to step after : a value holds until the next reading. Flux · room temperature and setpoint from(bucket: \"home\") |> range(start: v.timeRangeStart, stop: v.timeRangeStop) |> filter(fn: (r) => r._measurement == \"heating\" and r.channel == \"heat\") |> filter(fn: (r) => r._field == \"temperatureC\" or r._field == \"setpointC\") |> aggregateWindow(every: v.windowPeriod, fn: last, createEmpty: false) Gaps between reports The longest gap between two reports from the receiver each day, in minutes, per channel. Watching it for a while shows what normal reporting looks like, before choosing how long a silence should count as a problem. Leave out the last line to see every gap. Flux · longest gap between reports per day, minutes from(bucket: \"home\") |> range(start: v.timeRangeStart, stop: v.timeRangeStop) |> filter(fn: (r) => r._measurement == \"heating_report\" and r._field == \"reported\") |> elapsed(unit: 1s) |> map(fn: (r) => ({r with _value: float(v: r.elapsed) / 60.0})) |> aggregateWindow(every: 1d, fn: max, createEmpty: false, timeSrc: \"_start\")"
 },
 {
  "title": "Keep a history in InfluxDB",
  "section": "Ask what the heating did, and why",
  "description": "With heating_command and heating_policy points, Flux in InfluxDB’s Data Explorer (or a Grafana panel) answers ",
  "url": "guide-history-influxdb.html#commands",
  "text": "With heating_command and heating_policy points, Flux in InfluxDB’s Data Explorer (or a Grafana panel) answers what was asked of the receiver, by whom, and what came of it. Replace home with your bucket. Flux · a command timeline, by origin from(bucket: \"home\") |> range(start: -7d) |> filter(fn: (r) => r._measurement == \"heating_command\" and r._field == \"request\") |> group(columns: [\"origin\"]) |> keep(columns: [\"_time\", \"origin\", \"channel\", \"ask\", \"outcome\", \"_value\"]) Flux · failed or refused commands, with why from(bucket: \"home\") |> range(start: -30d) |> filter(fn: (r) => r._measurement == \"heating_command\" and (r.outcome == \"failed\" or r.outcome == \"refused\")) |> filter(fn: (r) => r._field == \"reason\") |> keep(columns: [\"_time\", \"channel\", \"origin\", \"ask\", \"outcome\", \"_value\"]) Flux · hygiene runs per week from(bucket: \"home\") |> range(start: -12w) |> filter(fn: (r) => r._measurement == \"heating_policy\" and r.policy == \"hygiene\" and r.state == \"done\" and r._field == \"reason\") |> aggregateWindow(every: 1w, fn: count, createEmpty: true) Flux · frost activations from(bucket: \"home\") |> range(start: -90d) |> filter(fn: (r) => r._measurement == \"heating_policy\" and r.policy == \"frost\" and r._field == \"reason\") |> filter(fn: (r) => r.state == \"boosting\" or r.state == \"would boost\") Flux · dry run: what a policy would have done from(bucket: \"home\") |> range(start: -7d) |> filter(fn: (r) => r._measurement == \"heating_policy\" and r.state == \"would boost\" and r._field == \"reason\") |> keep(columns: [\"_time\", \"policy\", \"channel\", \"_value\"]) A week in dry run, then the last query, shows what a policy would have done before you let it."
 },
 {
  "title": "Keep a history in InfluxDB",
  "section": "Other ways to write",
  "description": "node-red-contrib-influxdb adds InfluxDB nodes to the palette and can write the same measurements, fields and t",
  "url": "guide-history-influxdb.html#alternatives",
  "text": "node-red-contrib-influxdb adds InfluxDB nodes to the palette and can write the same measurements, fields and tags. It is a separate install, which this example avoids. Shape the reading the same way, as an object of fields and an object of tags."
 },
 {
  "title": "Connect a device",
  "description": "A device adapter sits between one device and its controller. It turns the device’s own MQTT messages into the controller’s neutral readings, and the controller’s neutral commands into messages the device understands.",
  "url": "guide-device-adapters.html",
  "text": "A device adapter sits between one device and its controller. It turns the device’s own MQTT messages into the controller’s neutral readings, and the controller’s neutral commands into messages the device understands."
 },
 {
  "title": "Connect a device",
  "section": "Before you wire it",
  "description": "The cover controller ( home-cover-controller ) is device-neutral. It sends commands as msg.cover_command = {op",
  "url": "guide-device-adapters.html#before",
  "text": "The cover controller ( home-cover-controller ) is device-neutral. It sends commands as msg.cover_command = {operation, position, requestId, generation, attempt} , where operation is set_position , stop or observe (read the cover now). An Open, close and stop only cover sends open , close , stop or observe . It expects readings back as msg.cover = {kind: \"observed\", …} and {kind: \"availability\", online} . An adapter does the translation for one kind of device, so the controller never needs to know which device it drives. With its Broker set, an adapter subscribes to its device’s topics and publishes to them itself. Pick the adapter for your device; see Choose an adapter . For a cover: the shelly cover node ( home-device-shelly-cover ) or the zigbee2mqtt cover node ( home-device-z2m-cover ). Have Node-RED’s MQTT broker node set up for your broker, to choose as each adapter’s Broker. Both adapters speak the device’s own MQTT messages, with no function nodes. Neither commands the device through Home Assistant. Both adapters report 0 = closed and 100 = open . If your device runs the other way, set Invert positions on the controller."
 },
 {
  "title": "Connect a device",
  "section": "Give each adapter a broker",
  "description": "Each adapter has a Broker setting: Node-RED’s MQTT broker node, which every adapter requires: without one it i",
  "url": "guide-device-adapters.html#broker",
  "text": "Each adapter has a Broker setting: Node-RED’s MQTT broker node, which every adapter requires: without one it is an invalid configuration. It subscribes to its device’s topics (exactly <base>/<friendly name> , its /availability and, for a light, its /set for a Zigbee2MQTT device, as a friendly name can contain / ; <prefix>/# for a shelly cover or switch; exactly <prefix>/status/switch:<id> , <prefix>/events/rpc and <prefix>/online for shelly power) and publishes on them itself, with no MQTT in, MQTT out or Status nodes; an MQTT in or Status node still wired in isn’t acted on, and the adapter says so in a warning once per deploy and on its status. It reads its device on each connect too (a Zigbee2MQTT group and a zigbee2mqtt sensor excepted, as they can’t be asked: a sensor’s state comes with its next change), so a room or cover controller has a fresh reading after a restart without a Status node. Opening and saving an adapter offers the first broker in your flows. This guide’s topic tables say which topics."
 },
 {
  "title": "Connect a device",
  "section": "Wire either adapter the same way",
  "description": "Both adapters have one input and one output, which goes to the cover controller. Its Broker The device’s topic",
  "url": "guide-device-adapters.html#shape",
  "text": "Both adapters have one input and one output, which goes to the cover controller. Its Broker The device’s topics ⇄ Adapter Device messages ↔ neutral messages ⇄ Cover controller Requests and confirmation Reports: the adapter reads them from the broker → controller. Commands: controller output 1 → adapter, which publishes them. Two wires for either adapter From Connect to Why Controller output 1 Adapter input Neutral device commands. Adapter output Controller input Readings and availability for the controller. Anything else that reaches an adapter’s input is ignored."
 },
 {
  "title": "Connect a device",
  "section": "Wire a shelly cover",
  "description": "The shelly cover node connects a Gen2-or-later relay device in cover mode, over the device’s own MQTT API. The",
  "url": "guide-device-adapters.html#shelly-cover",
  "text": "The shelly cover node connects a Gen2-or-later relay device in cover mode, over the device’s own MQTT API. The covers guide walks through its full wiring; this is the summary. shelly cover settings Setting Default What to set MQTT topic prefix None: required The device’s topic prefix: its device ID unless a custom prefix is set on the device. It cannot contain + or # . Cover ID 0 0 , or 1 for a device’s second cover. Prepare the device. Calibrate the cover on the device. Turn MQTT on with Enable MQTT Control (the default); without it the device ignores the commands. Keep RPC status notifications on (also the default) so each change is reported. Choose its Broker. It subscribes to <prefix>/# and reads <prefix>/status/cover:<id> , change notifications on <prefix>/events/rpc , and availability on <prefix>/online . Choose the controller’s cover type. A calibrated Shelly cover works with Takes a position (0 to 100) or Open, close and stop only ; with the second, open and close are sent as the device’s own commands and confirmed from the end state it reports. A cover known to be uncalibrated refuses them with not-calibrated . No position, no guess. A cover that is not calibrated, or does not know its position, has no position to report. The controller’s command in hand fails with reason not-calibrated or position-unknown , and no position is sent to an uncalibrated cover."
 },
 {
  "title": "Connect a device",
  "section": "Wire a zigbee2mqtt cover",
  "description": "The zigbee2mqtt cover node connects a Zigbee2MQTT cover (a blind, shutter or curtain motor) over Zigbee2MQTT’s",
  "url": "guide-device-adapters.html#zigbee2mqtt",
  "text": "The zigbee2mqtt cover node connects a Zigbee2MQTT cover (a blind, shutter or curtain motor) over Zigbee2MQTT’s MQTT messages. zigbee2mqtt cover settings Setting Default What to set Base topic zigbee2mqtt Zigbee2MQTT’s base topic, unless you changed it in Zigbee2MQTT’s settings. Friendly name None: required The device’s friendly name in Zigbee2MQTT (or its IEEE address if it has none). Neither setting can contain + or # . With no Name , the node is labelled with the friendly name. zigbee2mqtt cover topics Topic Direction Carries <base>/<friendly name> Broker → adapter The device’s whole state as JSON. <base>/<friendly name>/availability Broker → adapter Online or offline. <base>/<friendly name>/set Adapter → broker Position and open, close or stop commands. <base>/<friendly name>/get Adapter → broker A request for a fresh reading, each time the broker connects and when the controller asks. Choose its Broker. It subscribes to <base>/<friendly name> and its /availability itself. Turn on availability in Zigbee2MQTT. Availability needs Zigbee2MQTT’s availability setting. Without it, the cover is taken as available. The adapter accepts {\"state\": \"online\"} or {\"state\": \"offline\"} , or plain online or offline , and turns it into {kind: \"availability\", online} . Choose the controller’s cover type. See which cover type fits below. The adapter reads each state report like this: Position comes from position , 0 closed and 100 open as Zigbee2MQTT reports by default. If yours runs the other way, set Invert positions on the controller, or the device’s invert_cover option. Motion comes from motor_state ( opening , closing , stopped ; pause reads as stopped), from moving ( UP , DOWN , STOP ), or from running when it is false (stopped). A cover that reports no motion is confirmed by the controller’s Settle time . End state , for a cover with no position, comes from Zigbee2MQTT’s OPEN or CLOSE , but only once its motion says it has stopped: before that, the state can show where it is going rather than where it is. Time : observedAt is when the report arrived, never a time the device gives. Battery and charging status are passed on as reported facts; the controller never acts on them."
 },
 {
  "title": "Connect a device",
  "section": "Choose the controller’s cover type",
  "description": "The controller’s Cover setting must match what the device reports. Which cover type fits The device Set Cover ",
  "url": "guide-device-adapters.html#cover-type",
  "text": "The controller’s Cover setting must match what the device reports. Which cover type fits The device Set Cover to How a move is confirmed Reports a position (a calibrated shelly cover; a zigbee2mqtt cover that reports position ) Takes a position (0 to 100); a calibrated shelly cover also works with Open, close and stop only A stopped report at the target, or the same position for the settle time. Reports no position (a zigbee2mqtt cover with only OPEN / CLOSE ) Open, close and stop only A reported end state, or a move that ran for its Full travel time . With no motion reports either, it cannot be confirmed, and the controller says so. If a position cover receives a reading with no position, the controller’s error says: “observed cover reading has no position: for a cover that reports none, set the cover node’s Cover to \"Open, close and stop only\"”."
 },
 {
  "title": "Connect a device",
  "section": "What each adapter sends",
  "description": "You send requests such as \"open\" , 60 or \"stop\" to the controller, as in the covers guide . The controller tur",
  "url": "guide-device-adapters.html#commands",
  "text": "You send requests such as \"open\" , 60 or \"stop\" to the controller, as in the covers guide . The controller turns them into neutral commands, and the adapter sends these: Neutral command to device message Controller command shelly cover, on <prefix>/command/cover:<id> zigbee2mqtt cover set_position pos,<0-100> {\"position\": <0-100>} on …/set open open {\"state\": \"OPEN\"} on …/set close close {\"state\": \"CLOSE\"} on …/set stop stop {\"state\": \"STOP\"} on …/set observe status_update : the device reports a fresh status {\"position\": \"\"} on …/get , or {\"state\": \"\"} for a cover with no position Some Zigbee2MQTT devices cannot be read through …/get ; they still report their position whenever it changes. With a Broker, the adapter reads the cover each time the broker connects, so the controller has a fresh reading after a restart. To make the controller read it again yourself, send it its startup message: Inject → cover controller · read the cover again msg.cover = {kind: \"startup\"}; return msg;"
 },
 {
  "title": "Connect a device",
  "section": "Wire a shelly switch",
  "description": "The shelly switch node connects one switch channel of a Gen2-or-later relay, over the device’s own MQTT API, u",
  "url": "guide-device-adapters.html#shelly-switch",
  "text": "The shelly switch node connects one switch channel of a Gen2-or-later relay, over the device’s own MQTT API, used the way the device is set up. It reads the device’s configuration for its channel each time the broker connects and whenever the device comes online, and shows what it found in its status. shelly switch settings Setting Default What to set MQTT topic prefix None: required The device’s topic prefix: its device ID unless a custom prefix is set on the device. It cannot contain + or # . Switch ID 0 0 , or the number of another switch on a device with more than one. Use one node per switch. Mode As the device is set up Leave it to read the device’s own configuration, or set detached or relay to override it. Set it when the configuration can’t be read. Target Empty When the relay is a room light: its id in the room’s Targets JSON, marked \"onOffOnly\": true . Empty when the relay only powers smart bulbs. Choose its Broker. It subscribes to <prefix>/# and publishes to the device itself. The configuration request’s reply is addressed under the same prefix, so nothing more is needed. Detached: the switch drives the room. Without a Target, the relay stays on to power smart bulbs. Wire the adapter’s first output to a switch lighting policy : a toggle switch’s flips become edges, with the device’s status as the baseline, and a push button’s single, double or long presses become actions (the switch policy acts on single and double; long is passed on for later use). The relay is never commanded, and a relay that reports off is flagged in the status: the bulbs have lost power. Any other mode: the relay is the light. The adapter reports the relay’s on/off state on its first output, with whether a person changed it at the switch, and takes on and off. With a Target: the relay is a room light, in either mode. Wire the room controller’s light commands output (its first) into the adapter, and the adapter’s readings output (its second) back into the room. The room’s ON and OFF for the Target switch the relay, and its state comes back as the room’s readings, with a change nobody here asked for (a person at a switch the relay follows, the Shelly app) as a person’s. Detached, the presses still go to the switch policy on the first output. See As a room light . No configuration, no guess. If the device doesn’t answer within 10 seconds, the status says configuration unreadable: set Mode , and nothing is passed on until the Mode setting says how."
 },
 {
  "title": "Connect a device",
  "section": "Wire a wled backlight",
  "description": "The wled node connects a WLED light strip behind a TV to a backlighting controller , over WLED’s own MQTT, as ",
  "url": "guide-device-adapters.html#wled",
  "text": "The wled node connects a WLED light strip behind a TV to a backlighting controller , over WLED’s own MQTT, as a light on the light contract: the controller’s msg.light on and off become WLED’s ON and OFF , and the brightness WLED reports after every change becomes the light’s msg.light readings (0 is off). Turn on MQTT in WLED. Under Config → Sync Interfaces → MQTT, set your broker and note the Device Topic (WLED’s default is wled/ and its MAC address). Add a wled node. To give the backlight its own colours or effect, save them as a preset in WLED and set the node’s On preset to its id: each time it turns on, it gets that look. Choose its Broker , set Device topic to WLED’s, and give it a Target , the light’s id, such as backlight (required). It subscribes to <device topic>/g and /status itself. Wire it to the controller both ways. The backlighting controller’s first output into the wled node; the wled node’s output back into the controller. Give the controller its Target. Set the backlighting controller’s Target to the wled node’s. WLED doesn’t say who changed it, so switching it from its own app reads as a manual change, as it should. On the firmware we tested it keeps none of its state retained and can’t be asked for it over MQTT (WLED’s documentation doesn’t say either way): it publishes only when it changes. So after a Node-RED restart the backlight has no reading until it next changes. Full reference: WLED ."
 },
 {
  "title": "Connect a device",
  "section": "Wire a zigbee2mqtt light",
  "description": "The zigbee2mqtt light node connects one Zigbee2MQTT light, or a Zigbee2MQTT group, to a room lighting controll",
  "url": "guide-device-adapters.html#zigbee2mqtt-light",
  "text": "The zigbee2mqtt light node connects one Zigbee2MQTT light, or a Zigbee2MQTT group, to a room lighting controller : the room’s neutral commands become Zigbee2MQTT’s /set messages, and the light’s reports become readings. Use one per light in the room’s Targets JSON. zigbee2mqtt light settings Setting Default What to set Target None: required The light’s id in the room’s Targets JSON. Base topic zigbee2mqtt Zigbee2MQTT’s base topic. Friendly name None: required The light’s or group’s name in Zigbee2MQTT. Zigbee2MQTT group Off On for a group. Choose its Broker. It subscribes to the light’s state, its /set topic (to see other people’s commands) and its availability, publishes the room’s commands, and reads the light each time the broker connects. Wire it to the room both ways. The room’s light commands output (its first) into the adapter; the adapter’s output (its readings) back into the room. One wire from the room can feed every light’s adapter. A group takes the same commands; Zigbee2MQTT works out its state from what it sent and its members’ reports. A group has no availability and can’t be asked to report. Each light’s availability is shown on its control state and in the room’s status, and changes nothing. Full reference: Zigbee2MQTT light ."
 },
 {
  "title": "Connect a device",
  "section": "Wire a sensor or a power meter",
  "description": "Choose its Broker. Required. A zigbee2mqtt sensor subscribes to its device topic and availability; a zigbee2mq",
  "url": "guide-device-adapters.html#sensors-power",
  "text": "Choose its Broker. Required. A zigbee2mqtt sensor subscribes to its device topic and availability; a zigbee2mqtt power node to the same, and asks the plug for its power on each connect; a shelly power node to its switch channel’s status, events/rpc and online , and asks for the channel’s status on each connect. Wire the sensor’s outputs. Output 1 (motion and presence) into the room’s occupancy fusion; output 2 (the light level) into its motion lighting policy. Wire a power meter both ways. For a projector: the display controller’s device output (its second) into the power node, and its output back into the controller, which asks it for a reading when it needs one. For a scene’s End below: its output into the scene. The TV and the projector’s IR are wired the same way from the display controller’s device output: to a sony bravia node and back, and to a broadlink ir node. See Run a home theatre ."
 },
 {
  "title": "Connect a device",
  "section": "Choose an adapter",
  "description": "shelly cover A Gen2-or-later relay device in cover mode, calibrated on the device. Position covers, or open, c",
  "url": "guide-device-adapters.html#choose",
  "text": "shelly cover A Gen2-or-later relay device in cover mode, calibrated on the device. Position covers, or open, close and stop only (calibrated). It subscribes to <prefix>/# . zigbee2mqtt cover A Zigbee cover paired with Zigbee2MQTT. Position covers, or open, close and stop only. It subscribes to the device topic and its availability. zigbee2mqtt light A Zigbee light or group paired with Zigbee2MQTT, for a room lighting controller. It subscribes to the light’s state, /set and availability. shelly switch A Gen2-or-later relay behind a wall switch: in detached mode, the switch’s presses for the switch policy; otherwise, the relay as the light. It subscribes to <prefix>/# . zigbee2mqtt button One button of a Zigbee2MQTT button or remote, for a room’s switch policy: its presses as single, double and long, from a fixed list per supported model. It subscribes to the device topic and its availability. zigbee2mqtt sensor A Zigbee motion, presence or light sensor paired with Zigbee2MQTT, for a room’s occupancy fusion and motion lighting policy. It subscribes to the device topic and its availability. everything presence one An Everything Presence One (ESPHome), for a room’s occupancy fusion and motion lighting policy: its PIR, mmWave radar and light sensor. apollo r pro-1 An Apollo R PRO-1 (ESPHome), for a room’s occupancy fusion and motion lighting policy: its two radars and its light sensor. zigbee2mqtt power A Zigbee plug or meter paired with Zigbee2MQTT, as a power reading: a display controller’s projector power, or a scene’s End below. shelly power A Shelly Gen2+ switch channel that meters power ( apower ), as a power reading for a display controller’s projector or a scene’s End below. It subscribes to the switch’s status, events/rpc and online . sony bravia A Sony Bravia TV, for a display controller’s TV: its power over the TV’s own local REST API, with a pre-shared key. No broker. broadlink ir A Broadlink RM4 mini infrared blaster, for a display controller’s projector power: it sends learned codes over the local network. No broker. wled A WLED strip as a TV backlight, for a backlighting controller: a light with a Target, on and off. It subscribes to its device topic’s /g and /status . For any other device, the controller’s neutral commands and readings are the contract to map to; for a light, the room’s neutral light contract ."
 },
 {
  "title": "Connect a device",
  "section": "Check the result",
  "description": "Wire controller output 2 to a Debug node, then watch the adapter’s node status as well. Read the outcome What ",
  "url": "guide-device-adapters.html#check",
  "text": "Wire controller output 2 to a Debug node, then watch the adapter’s node status as well. Read the outcome What you see What it means Adapter status “waiting for the device” No device message has arrived yet. Check its Broker, and the prefix or friendly name. shelly cover status The cover’s last state and position. zigbee2mqtt cover status as a position (such as 60% ), an end state, or a motion with a position Reports are arriving and being read. zigbee2mqtt cover status “online” / “offline” The last message was an availability report. Controller result not-calibrated / position-unknown A shelly cover cannot provide a usable position. Calibrate it on the device. Controller result unavailable The device is offline. No command is sent; it is read again when it returns. Controller error “observed cover reading has no position” A zigbee2mqtt cover reports no position: set the controller’s Cover to Open, close and stop only . No command reaches the device Check the adapter’s Broker, and that the node isn’t marked invalid. For a shelly cover, check Enable MQTT Control ; for a zigbee2mqtt cover, check the base topic and friendly name. Importable examples are in the package’s examples folder ( Import → Examples in the editor): Shelly cover.json wires a shelly cover, Cover control.json a zigbee2mqtt cover, Shelly switch.json a shelly switch as a room’s relay light, and Home theatre equipment.json the display’s device nodes. Each uses one broker config node, “your MQTT broker”, whose host you set. See also Wire a cover and the cover controller reference . Sources: shelly cover, zigbee2mqtt cover and cover controller editor help; the Shelly cover and Cover control example flows."
 },
 {
  "title": "Zigbee2MQTT light",
  "description": "Message shapes, output ports and settings for the adapter between a room lighting controller and a Zigbee2MQTT light or group.",
  "url": "node-z2m-light.html",
  "text": "Message shapes, output ports and settings for the adapter between a room lighting controller and a Zigbee2MQTT light or group."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Neutral commands in, Zigbee2MQTT out",
  "description": "The zigbee2mqtt light node (type home-device-z2m-light ; canvas label: its name, its friendly name, or “zigbee",
  "url": "node-z2m-light.html#summary",
  "text": "The zigbee2mqtt light node (type home-device-z2m-light ; canvas label: its name, its friendly name, or “zigbee2mqtt light”) translates a room lighting controller’s neutral light commands into Zigbee2MQTT’s /set payloads, and the light’s reports into neutral readings. Use one per light in the room’s targets. It also tells the room’s own commands from someone else’s, and skips a restyle the light already shows; both depend on Zigbee2MQTT’s units, so they are done here rather than in the room. Looking for wiring? Follow Wire the room . For a light that isn’t Zigbee2MQTT’s, see the neutral light contract . The devices: Zigbee2MQTT’s supported devices (its page there names each device’s fields)."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Inputs",
  "description": "Input messages From Message Effect Room controller, output 1 msg.light = {kind: \"command\", target, state, brig",
  "url": "node-z2m-light.html#inputs",
  "text": "Input messages From Message Effect Room controller, output 1 msg.light = {kind: \"command\", target, state, brightnessPct?, colorTempKelvin?, transitionSeconds?, colour?, restyle?, source, id} For its own Target only: published on zigbee2mqtt/<device>/set . Others are ignored, so one wire can feed every light’s node. Room controller, output 1 msg.light = {kind: \"observe\", target, refresh?} For a light: {\"state\": \"\"} on zigbee2mqtt/<device>/get , asking it to report. With refresh: true (an activity’s re-read), the same for a light; a group, which can’t be asked, answers from its last report, stamped as of the refresh. For a group at the room’s startup, or with no report since Node-RED started: nothing, and the room waits for Zigbee2MQTT’s next state for it. The broker, on zigbee2mqtt/<device>/# The light’s state on zigbee2mqtt/<device> A reading on its output. The broker, on zigbee2mqtt/<device>/# A command on zigbee2mqtt/<device>/set Its own echo is dropped; someone else’s becomes an external reading. Retained messages are ignored. The broker, on zigbee2mqtt/<device>/# zigbee2mqtt/<device>/availability An availability reading. Not for a group. Topics are shown with the default base topic; <device> is the friendly name. Messages on other topics are ignored."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Outputs",
  "description": "One output port Port Message Connect to 1 · To the room msg.light readings: observed , external , echo-changed",
  "url": "node-z2m-light.html#outputs",
  "text": "One output port Port Message Connect to 1 · To the room msg.light readings: observed , external , echo-changed , skipped , sent , availability The room lighting controller’s input. An observed reading is {kind: \"observed\", target, on, brightnessPct?, colorTempKelvin?, fields, showsLast, observedAt} : the values are the light’s, converted back to percent and kelvin; fields lists what it has reported since start ( brightness , colorTemp ); showsLast says it shows exactly the last command sent, in Zigbee2MQTT’s own units. observedAt is when the report arrived."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name / name Empty The canvas label. Brok",
  "url": "node-z2m-light.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name / name Empty The canvas label. Broker / broker None Node-RED’s MQTT broker node, required: without one the node is an invalid configuration. The node subscribes to its device’s topics ( <base>/<friendly name> , its /set and its /availability (exactly these: a friendly name can contain / )) and publishes on them itself, so no MQTT in, MQTT out or Status node goes around it. A device message wired into its input (an MQTT in left wired in) isn’t acted on, so nothing is doubled, and the node says so (see By wire ). Its own commands come back through its subscription, so it still tells them from someone else’s. It reads its light on each connect (not a group, which Zigbee2MQTT can’t be asked). Opening and saving the node offers the first broker in your flows. Target / target None: required The light’s id in the room controller’s Targets JSON. Base topic / baseTopic zigbee2mqtt Zigbee2MQTT’s base topic. It cannot contain + or # . Friendly name / friendlyName None: required The light’s or group’s name in Zigbee2MQTT. It cannot contain + or # . Zigbee2MQTT group / group Off On for a Zigbee2MQTT group of lights rather than one light."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Device payloads",
  "description": "Each command becomes a Zigbee2MQTT /set payload, in this order: the state, brightness (1-254, from percent; 0 ",
  "url": "node-z2m-light.html#device-topics",
  "text": "Each command becomes a Zigbee2MQTT /set payload, in this order: the state, brightness (1-254, from percent; 0 % is 1, the dimmest), color_temp (mireds, from kelvin), color ( {hue, saturation} , from the contract’s colour ), then transition (from transitionSeconds ). An OFF is {\"state\":\"OFF\"} alone. A styled ON, as published {\"state\":\"ON\",\"brightness\":64,\"color_temp\":400,\"transition\":1} A restyle ( restyle: true , sent only for a light already on) is not published when the light’s last report already shows exactly those values; the node answers {kind: \"skipped\", target, id, observedAt} with the time of that report. A restyle it does publish is answered {kind: \"sent\", target, id} . Any other command is always published."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Its own commands and someone else’s",
  "description": "Its own: a command on /set exactly as it sent one in the last 5 seconds, even seen twice. Its own, changed on ",
  "url": "node-z2m-light.html#echo",
  "text": "Its own: a command on /set exactly as it sent one in the last 5 seconds, even seen twice. Its own, changed on the way: an ON or OFF arriving while one of its own with that power hasn’t come back, as when a function cut it to {\"state\":\"ON\"} : an echo-changed reading, never someone else’s. Someone else’s: anything else: {kind: \"external\", target, state, setsValues, observedAt} , where setsValues says it sets brightness, colour or an effect. The room may take it as a person’s change."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Groups",
  "description": "A group takes the same commands. Zigbee2MQTT works out a group’s state itself, from what it sent and its membe",
  "url": "node-z2m-light.html#groups",
  "text": "A group takes the same commands. Zigbee2MQTT works out a group’s state itself, from what it sent and its members’ reports, so the group’s report follows a command at once. A group has no availability and can’t be asked to report. An activity’s refresh (an observe with refresh: true , as the room sends for activity lighting) is answered from the group’s last report, retained or seen since Node-RED started, stamped as of the refresh: Zigbee2MQTT publishes the group’s state again whenever a member changes, so that report is current, and activity lighting’s refreshes keep it confirmed. The room’s startup observe isn’t answered: the room waits for Zigbee2MQTT’s next state for the group, as before. With no report since Node-RED started (one saved from before a restart doesn’t count: the lights may have changed meanwhile) a refresh isn’t answered either, and activity lighting shows the light as unobserved. Switch on the group’s retain in Zigbee2MQTT : retain: true under the group in Zigbee2MQTT’s configuration.yaml (it is off by default). Zigbee2MQTT doesn’t retain a group’s state by default, so after a restart the room has no reading for the group until it changes, and an activity that holds it waits on it. With retain, the broker gives the node the group’s last state as soon as it subscribes."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Availability",
  "description": "zigbee2mqtt/<device>/availability becomes {kind: \"availability\", target, online} on its output. The room shows",
  "url": "node-z2m-light.html#availability",
  "text": "zigbee2mqtt/<device>/availability becomes {kind: \"availability\", target, online} on its output. The room shows it on the light’s control sensor and in its status, and changes nothing because of it. It needs Zigbee2MQTT’s availability setting on."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "Status",
  "description": "waiting for the device (or group · waiting for its state ), grey ring, until the first report. group · no stat",
  "url": "node-z2m-light.html#status",
  "text": "waiting for the device (or group · waiting for its state ), grey ring, until the first report. group · no state yet: set retain: true for it in Zigbee2MQTT (yellow ring): a group that has had no state 30 seconds after it started. A group can’t be asked for its state, so without Zigbee2MQTT retaining it there is none until it changes, and an activity holding it reports it unobserved . on · 25% 2500K (green) or off (grey) after a report. offline (grey ring) after an availability message saying so. invalid configuration (red ring): a setting is missing or unusable, including a Broker that isn’t in the flows; the reason is in the log."
 },
 {
  "title": "Zigbee2MQTT light",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-z2m-light.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Zigbee2MQTT cover",
  "description": "Message shapes, output ports and settings for the adapter between a cover controller and a Zigbee2MQTT blind, shutter or curtain motor.",
  "url": "node-z2m-cover.html",
  "text": "Message shapes, output ports and settings for the adapter between a cover controller and a Zigbee2MQTT blind, shutter or curtain motor."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "Neutral commands in, Zigbee2MQTT out",
  "description": "The zigbee2mqtt cover node (type home-device-z2m-cover ; canvas label: its name, its friendly name, or “zigbee",
  "url": "node-z2m-cover.html#summary",
  "text": "The zigbee2mqtt cover node (type home-device-z2m-cover ; canvas label: its name, its friendly name, or “zigbee2mqtt cover”) translates a cover controller’s neutral commands into Zigbee2MQTT’s set and get messages, and the device’s state reports into neutral cover readings. It subscribes to its device’s topics and publishes on them itself, through its Broker , which it requires. Never Home Assistant. Looking for wiring? Follow Wire a zigbee2mqtt cover , then Wire a cover for the controller side. The devices: Zigbee2MQTT’s supported devices (its page there names each device’s fields)."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "Inputs",
  "description": "Input messages From Message Effect Cover controller, output 1 msg.cover_command = {operation, position, …} set",
  "url": "node-z2m-cover.html#inputs",
  "text": "Input messages From Message Effect Cover controller, output 1 msg.cover_command = {operation, position, …} set_position , open , close , stop and observe are translated. Other operations are ignored. The broker, on zigbee2mqtt/<device> The device’s state JSON A reading when it carries a position, a motion or an end state; otherwise ignored. The broker, on zigbee2mqtt/<device>/availability {\"state\": \"online\"} / \"offline\" , or plain online / offline Availability. Topics are shown with the default base topic; <device> is the friendly name. Messages on other topics are ignored."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "Outputs",
  "description": "One output port Port Message Connect to 1 · To the cover controller msg.cover = {kind: \"observed\", position, s",
  "url": "node-z2m-cover.html#outputs",
  "text": "One output port Port Message Connect to 1 · To the cover controller msg.cover = {kind: \"observed\", position, state, motion, observedAt, battery, charging} or {kind: \"availability\", online} The cover controller’s input. Fields other than kind and observedAt appear only when reported. observedAt is when the report arrived, never a time the device gives. battery and charging (from charging_status , as text) are passed on."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-z2m-cover.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, required: without one the node is an invalid configuration. The node subscribes to its device’s topics ( <base>/<friendly name> and its /availability (exactly these: a friendly name can contain / )) and publishes on them itself, so no MQTT in, MQTT out or Status node goes around it. A device message wired into its input (an MQTT in left wired in) isn’t acted on, so nothing is doubled, and the node says so (see By wire ). It reads its cover on each connect. Opening and saving the node offers the first broker in your flows. Base topic baseTopic · string zigbee2mqtt Zigbee2MQTT’s base topic, unless changed in its settings. It cannot contain + or # . Friendly name friendlyName · string Empty Required. The device’s friendly name in Zigbee2MQTT. It cannot contain + or # ."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "Device topics and payloads",
  "description": "Messages sent Controller command Topic Payload set_position zigbee2mqtt/<device>/set {\"position\": <0-100>} , r",
  "url": "node-z2m-cover.html#device-topics",
  "text": "Messages sent Controller command Topic Payload set_position zigbee2mqtt/<device>/set {\"position\": <0-100>} , rounded and clamped open zigbee2mqtt/<device>/set {\"state\": \"OPEN\"} close zigbee2mqtt/<device>/set {\"state\": \"CLOSE\"} stop zigbee2mqtt/<device>/set {\"state\": \"STOP\"} observe zigbee2mqtt/<device>/get {\"position\": \"\"} , or {\"state\": \"\"} once the device has reported a state without a position Some devices can’t be read through …/get ; they still report their position whenever it changes."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "How a report is read",
  "description": "Position is position from 0 (closed) to 100 (open), as Zigbee2MQTT reports by default. Set invert on the contr",
  "url": "node-z2m-cover.html#readings",
  "text": "Position is position from 0 (closed) to 100 (open), as Zigbee2MQTT reports by default. Set invert on the controller, or the device’s invert_cover option, if yours runs the other way. Motion comes from motor_state ( opening , closing , stopped ; pause reads as stopped), else moving ( UP , DOWN , STOP ), else running: false as stopped. A cover that reports none is confirmed by the controller’s settle time. End state : with a position, open only at 100 and closed only at 0. Without a position, the device’s OPEN or CLOSE , but only once its motion says it has stopped. Set the controller’s Cover to Open, close and stop only for such a cover; one that reports no motion either cannot be confirmed, and the controller says so."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "Availability",
  "description": "zigbee2mqtt/<device>/availability becomes msg.cover = {kind: \"availability\", online} on its output. It needs Z",
  "url": "node-z2m-cover.html#availability",
  "text": "zigbee2mqtt/<device>/availability becomes msg.cover = {kind: \"availability\", online} on its output. It needs Zigbee2MQTT’s availability setting on; without it the cover is taken as available."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "Status",
  "description": "waiting for the device (grey ring) until the first reading. online (green) or offline (grey ring) after an ava",
  "url": "node-z2m-cover.html#status",
  "text": "waiting for the device (grey ring) until the first reading. online (green) or offline (grey ring) after an availability message. After a report: the position, such as 60% , or the end state, or position unknown ; while moving it is prefixed with the motion, such as closing · 60% . invalid configuration (red ring): a setting is missing or unusable, including a Broker that isn’t in the flows; the reason is in the log."
 },
 {
  "title": "Zigbee2MQTT cover",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-z2m-cover.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Zigbee2MQTT sensor",
  "description": "Message shapes, output ports and settings for the adapter between a Zigbee2MQTT motion, presence or light sensor and a room's occupancy fusion and motion lighting policy.",
  "url": "node-z2m-sensor.html",
  "text": "Message shapes, output ports and settings for the adapter between a Zigbee2MQTT motion, presence or light sensor and a room's occupancy fusion and motion lighting policy."
 },
 {
  "title": "Zigbee2MQTT sensor",
  "section": "A sensor’s reports, as the room takes them",
  "description": "The zigbee2mqtt sensor node (type home-device-z2m-sensor ; canvas label: its name, its friendly name, or “zigb",
  "url": "node-z2m-sensor.html#summary",
  "text": "The zigbee2mqtt sensor node (type home-device-z2m-sensor ; canvas label: its name, its friendly name, or “zigbee2mqtt sensor”) turns a Zigbee2MQTT sensor’s state reports into the messages occupancy fusion and the motion lighting policy take, and a door or window sensor’s contact into the reading the open too long and cover comfort policies take. It subscribes through Node-RED’s MQTT broker node itself: no MQTT in, change or function nodes, and never Home Assistant. Looking for wiring? Follow Motion and occupancy . The devices: Zigbee2MQTT’s supported devices (its page there names each device’s fields)."
 },
 {
  "title": "Zigbee2MQTT sensor",
  "section": "Inputs",
  "description": "Input messages From Message Effect The broker <base>/<friendly name> : the device’s state as JSON Its occupanc",
  "url": "node-z2m-sensor.html#inputs",
  "text": "Input messages From Message Effect The broker <base>/<friendly name> : the device’s state as JSON Its occupancy, presence, light level and contact, as below. The broker <base>/<friendly name>/availability : {\"state\": \"online\" | \"offline\"} or plain text Shown on the status. An MQTT in node wired to its input changes nothing."
 },
 {
  "title": "Zigbee2MQTT sensor",
  "section": "Outputs",
  "description": "Three output ports Port Message Connect to 1 · Motion and presence {source: \"motion\" | \"presence\", payload: tr",
  "url": "node-z2m-sensor.html#outputs",
  "text": "Three output ports Port Message Connect to 1 · Motion and presence {source: \"motion\" | \"presence\", payload: true | false} Occupancy fusion’s input. 2 · Light level {source: \"illuminance\", payload: <lux>} The motion lighting policy’s input. 3 · Contact or leak {topic: <friendly name>, source: \"contact\", payload: \"open\" | \"closed\" | \"unavailable\"} , or {topic, source: \"leak\", payload: \"wet\" | \"dry\" | \"unavailable\"} An open too long policy, or a cover comfort policy’s window; a leak policy. Zigbee2MQTT’s contact is true when the contact is made, that is closed , and false when open: output 3 says it the right way round. While the device is offline it says \"unavailable\" , and the next report says where it is. A retained contact (with retain set for the device) is the door’s position when last reported, so it’s passed on. Only a change is sent, but for the first contact after each start, passed on even if unchanged, as the cover comfort policy waits for a fresh reading after a restart. A leak sensor’s water_leak is true when wet; output 3 says wet or dry, and the same rules apply."
 },
 {
  "title": "Zigbee2MQTT sensor",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-z2m-sensor.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node, the one Zigbee2MQTT uses. The node subscribes to exactly <base>/<friendly name> and its /availability (a friendly name can contain / ). Base topic baseTopic · string zigbee2mqtt Zigbee2MQTT’s base topic, unless changed in its settings. It cannot contain + or # . Friendly name friendlyName · string Empty Required. The device’s friendly name in Zigbee2MQTT. It cannot contain + or # . Occupancy is occupancyIs · motion | presence motion What the device’s occupancy field is: a PIR sensor’s motion, or presence on an mmWave sensor that reports it as occupancy."
 },
 {
  "title": "Zigbee2MQTT sensor",
  "section": "How a report is read",
  "description": "Occupancy ( occupancy ) is motion, or presence with Occupancy is set so; presence ( presence ) is presence. Li",
  "url": "node-z2m-sensor.html#readings",
  "text": "Occupancy ( occupancy ) is motion, or presence with Occupancy is set so; presence ( presence ) is presence. Light level is illuminance_lux where the device sends it (older devices, beside a raw illuminance ), otherwise illuminance , in lux. Only changes are sent: a report whose values haven’t changed, such as a battery or temperature update, sends nothing. A retained occupancy or presence , with retain set for the device in Zigbee2MQTT, is never acted on: after a restart it is an old reading, and a light switched on from it would be wrong. The next report the sensor sends is passed on, whatever it says. A retained light level is passed on. Availability shows on the status ( offline ); nothing is sent for it. After a restart the room learns the sensor’s state on its next change: Zigbee2MQTT doesn’t retain a device’s state by default, and a battery sensor can’t be asked for a reading."
 },
 {
  "title": "Zigbee2MQTT sensor",
  "section": "Status",
  "description": "waiting for the device (grey ring) until its first report. What it last read (dot): occupied · 120 lx (green) ",
  "url": "node-z2m-sensor.html#status",
  "text": "waiting for the device (grey ring) until its first report. What it last read (dot): occupied · 120 lx (green) while motion or presence is on, or clear (grey), with the light level when the sensor has one. offline (grey ring): the device reported itself unavailable. invalid configuration (red ring): a setting is missing or unusable, including no Broker; the reason is in the log."
 },
 {
  "title": "Zigbee2MQTT sensor",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-z2m-sensor.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Zigbee2MQTT button",
  "description": "Message shapes, output port, settings and supported models for the adapter between one button of a Zigbee2MQTT button or remote and a room's switch lighting policy.",
  "url": "node-z2m-button.html",
  "text": "Message shapes, output port, settings and supported models for the adapter between one button of a Zigbee2MQTT button or remote and a room's switch lighting policy."
 },
 {
  "title": "Zigbee2MQTT button",
  "section": "A press, as the switch policy takes it",
  "description": "The zigbee2mqtt button node (type home-device-z2m-button ; canvas label: its name, or its friendly name and bu",
  "url": "node-z2m-button.html#summary",
  "text": "The zigbee2mqtt button node (type home-device-z2m-button ; canvas label: its name, or its friendly name and button) turns the presses of one button of a Zigbee2MQTT button or remote into the gestures the switch policy takes: single, double and long. It subscribes through Node-RED’s MQTT broker node itself: no MQTT in, change or function nodes, and never Home Assistant. In the palette it is zigbee2mqtt button under home devices . Looking for wiring? Follow Wall switches . The devices: Zigbee2MQTT’s supported devices . Each model’s action names below are from its Zigbee2MQTT device page."
 },
 {
  "title": "Zigbee2MQTT button",
  "section": "Inputs",
  "description": "Input messages From Message Effect The broker <base>/<friendly name> : the device’s state as JSON, with the pr",
  "url": "node-z2m-button.html#inputs",
  "text": "Input messages From Message Effect The broker <base>/<friendly name> : the device’s state as JSON, with the press as its action A press of this node’s button, as a gesture (below). A report with no action (battery, link quality) sends nothing. The broker <base>/<friendly name>/availability online or offline , passed on. An MQTT in node wired to its input changes nothing."
 },
 {
  "title": "Zigbee2MQTT button",
  "section": "Output",
  "description": "One output port Port Message Connect to 1 · Presses and availability {source: \"switch-action\", payload: {actio",
  "url": "node-z2m-button.html#outputs",
  "text": "One output port Port Message Connect to 1 · Presses and availability {source: \"switch-action\", payload: {action: \"single\" | \"double\" | \"long\"}, observedAt} , and {source: \"switch-availability\", payload: \"online\" | \"offline\"} The switch policy’s input. It toggles the lights on single, switches them on at full brightness on double, and does nothing on long (saying so once)."
 },
 {
  "title": "Zigbee2MQTT button",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-z2m-button.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node, the one Zigbee2MQTT uses. The node subscribes to exactly <base>/<friendly name> and its /availability . Base topic baseTopic · string zigbee2mqtt Zigbee2MQTT’s base topic. It cannot contain + or # . Friendly name friendlyName · string Empty Required. The device’s friendly name in Zigbee2MQTT. It cannot contain + or # . Model model · string None Required. One of the models below: snzb-01 , snzb-01p , ikea-e2201 , ikea-e2490 or hue-tap-dial . Button button · string Empty For a model with several buttons, the one this node is (required then): on or off for the RODRET, 1 to 4 for the Hue tap dial. One node is one button: add a node per button."
 },
 {
  "title": "Zigbee2MQTT button",
  "section": "Supported models",
  "description": "Each model’s actions are fixed. An action outside its list is never guessed into a gesture. Supported models M",
  "url": "node-z2m-button.html#models",
  "text": "Each model’s actions are fixed. An action outside its list is never guessed into a gesture. Supported models Model Button Single Double Long Not a press SONOFF SNZB-01 ( snzb-01 ), SNZB-01P ( snzb-01p ) None single double long None IKEA E2201, RODRET ( ikea-e2201 ) on , off on , off Not supported: a double press sends two presses Not supported brightness_move_up , brightness_move_down , brightness_stop (a hold dims) IKEA E2490, BILRESA ( ikea-e2490 ) None on , off (a wheel press sends them in turn) on_double None off_double (a triple press), brightness_move_to_level (a turn) Philips Hue tap dial switch, 8719514440937/8719514440999 ( hue-tap-dial ) 1 to 4 button_N_press_release None button_N_hold_release dial_rotate_left_* , dial_rotate_right_* , brightness_step_up , brightness_step_down Zigbee2MQTT’s support for the BILRESA is unofficial. On the Hue tap dial, button_N_press and button_N_hold start a press whose release is the gesture: they send nothing themselves."
 },
 {
  "title": "Zigbee2MQTT button",
  "section": "How a press is read",
  "description": "Its own button only : another button’s actions are left to that button’s node. Not a press , or an action the ",
  "url": "node-z2m-button.html#readings",
  "text": "Its own button only : another button’s actions are left to that button’s node. Not a press , or an action the model doesn’t list: not sent, and said once per deploy, in a warning and a note on the status ( not a press , unknown action ). Retained : a retained action is an old one, and is never sent. Availability from Zigbee2MQTT’s availability topic is passed on as the switch policy’s switch-availability ."
 },
 {
  "title": "Zigbee2MQTT button",
  "section": "Status",
  "description": "waiting for the device (grey ring) until its first report. Its last gesture, single , double or long (green do",
  "url": "node-z2m-button.html#status",
  "text": "waiting for the device (grey ring) until its first report. Its last gesture, single , double or long (green dot). offline (grey ring): the device reported itself unavailable. unsupported model <model> (red ring): a Model this version doesn’t list. invalid configuration (red ring): a setting is missing or unusable, including no Broker or no Button for a model with several; the reason is in the log."
 },
 {
  "title": "Zigbee2MQTT button",
  "section": "By wire",
  "description": "A flow sends it nothing: it only reports. Through its Broker, it reads its device’s topics itself: a device to",
  "url": "node-z2m-button.html#by-wire",
  "text": "A flow sends it nothing: it only reports. Through its Broker, it reads its device’s topics itself: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Zigbee2MQTT power",
  "description": "Message shapes, output port and settings for the adapter that reads a Zigbee2MQTT plug or meter's power for a display controller or a scene.",
  "url": "node-z2m-power.html",
  "text": "Message shapes, output port and settings for the adapter that reads a Zigbee2MQTT plug or meter's power for a display controller or a scene."
 },
 {
  "title": "Zigbee2MQTT power",
  "section": "A plug’s watts, for whatever judges them",
  "description": "The zigbee2mqtt power node (type home-device-z2m-power ; canvas label: its name, its friendly name, or “zigbee",
  "url": "node-z2m-power.html#summary",
  "text": "The zigbee2mqtt power node (type home-device-z2m-power ; canvas label: its name, its friendly name, or “zigbee2mqtt power”) turns a Zigbee2MQTT plug or meter’s power into one neutral reading, msg.power . A display mode controller takes it as its projector’s power, judged with its own on and off watts, and a scene takes it for its End below . It subscribes through Node-RED’s MQTT broker node itself: no MQTT in, change or function nodes, and never Home Assistant. The devices: Zigbee2MQTT’s supported devices (its page there names each device’s fields). Looking for wiring? Follow Wire a sensor or a power meter , and projector power or Scenes ."
 },
 {
  "title": "Zigbee2MQTT power",
  "section": "Inputs",
  "description": "Input messages From Message Effect The broker <base>/<friendly name> : the device’s state as JSON Its power , ",
  "url": "node-z2m-power.html#inputs",
  "text": "Input messages From Message Effect The broker <base>/<friendly name> : the device’s state as JSON Its power , as below. The broker <base>/<friendly name>/availability Shown on the status. A display controller’s device output, or your flow msg.power = {kind: \"read\"} Asks the plug for its power: {\"power\": \"\"} on <base>/<friendly name>/get . It also asks each time the broker connects. A plug that doesn’t answer /get reports on its next change."
 },
 {
  "title": "Zigbee2MQTT power",
  "section": "Output",
  "description": "One output port Port Message Connect to 1 · Power readings msg.power = {kind: \"observed\", watts, observedAt} ,",
  "url": "node-z2m-power.html#outputs",
  "text": "One output port Port Message Connect to 1 · Power readings msg.power = {kind: \"observed\", watts, observedAt} , and msg.payload the watts A display controller’s input (its projector’s power), or a scene’s input (its End below). Fixed: watts only, from power as a number of 0 or more; anything else is ignored with a trace. A change is sent, and after a read request the next report too, changed or not: a display controller waits for a reading at every request, and a steady draw doesn’t change. observedAt is when the report arrived. A retained report (with retain set for the plug in Zigbee2MQTT) is an old one, so it is never passed on; the read on connect brings a fresh one."
 },
 {
  "title": "Zigbee2MQTT power",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-z2m-power.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node, the one Zigbee2MQTT uses. The node subscribes to exactly <base>/<friendly name> and its /availability , and publishes its read requests on /get . Base topic baseTopic · string zigbee2mqtt Zigbee2MQTT’s base topic, unless changed in its settings. It cannot contain + or # . Friendly name friendlyName · string Empty Required. The plug’s friendly name in Zigbee2MQTT. It cannot contain + or # ."
 },
 {
  "title": "Zigbee2MQTT power",
  "section": "Status",
  "description": "waiting for the device (grey ring) until its first report. <watts> W (dot): green above 0, grey at 0. offline ",
  "url": "node-z2m-power.html#status",
  "text": "waiting for the device (grey ring) until its first report. <watts> W (dot): green above 0, grey at 0. offline (grey ring): the device reported itself unavailable. invalid configuration (red ring): a setting is missing or unusable, including no Broker; the reason is in the log."
 },
 {
  "title": "Zigbee2MQTT power",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-z2m-power.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "zigbee2mqtt heating",
  "description": "What it reads, its readings and status, and its settings: a Zigbee2MQTT heating receiver’s heating and hot water, and the requests that set it.",
  "url": "node-z2m-heating.html",
  "text": "What it reads, its readings and status, and its settings: a Zigbee2MQTT heating receiver’s heating and hot water, and the requests that set it."
 },
 {
  "title": "zigbee2mqtt heating",
  "section": "See the heating. Know when it goes quiet.",
  "description": "Reads a Zigbee2MQTT heating receiver, the boiler’s wireless receiver, as neutral readings: its heating channel",
  "url": "node-z2m-heating.html#summary",
  "text": "Reads a Zigbee2MQTT heating receiver, the boiler’s wireless receiver, as neutral readings: its heating channel on output 1, and its hot water channel, if it has one, on output 2. It sends the receiver a setting only for a request on its input, and confirms it by reading it back; otherwise it only reads. Its status shows how often the receiver reports, so you can see what normal looks like for yours, and notice when it stops. In the palette it is zigbee2mqtt heating under home devices . Generic Zigbee2MQTT: any receiver whose channels Zigbee2MQTT exposes as …_heat and …_water properties. A heat-only receiver leaves output 2 silent but for its availability."
 },
 {
  "title": "zigbee2mqtt heating",
  "section": "What it reads",
  "description": "Its state , on <base>/<friendly name> : local_temperature_<channel> , temperature_setpoint_hold_<channel> , te",
  "url": "node-z2m-heating.html#reads",
  "text": "Its state , on <base>/<friendly name> : local_temperature_<channel> , temperature_setpoint_hold_<channel> , temperature_setpoint_hold_duration_<channel> , occupied_heating_setpoint_<channel> , system_mode_<channel> and running_state_<channel> , for heat and water . A retained (old) report isn’t used. Its availability , on …/availability , with Zigbee2MQTT’s availability feature on. On start : the receiver’s state isn’t retained, so each time its Broker connects it asks the receiver to report, …/get with the channel properties Zigbee2MQTT’s bridge/devices lists as readable for it, and only those, so Zigbee2MQTT logs no errors for properties the receiver hasn’t got. A get reads; it changes nothing. Read-only but for requests : it publishes to /set only for a request on its input, and has no setting that would."
 },
 {
  "title": "zigbee2mqtt heating",
  "section": "Inputs",
  "description": "Only requests : it reads the receiver itself, through its Broker. Anything else by wire is refused: its status",
  "url": "node-z2m-heating.html#inputs",
  "text": "Only requests : it reads the receiver itself, through its Broker. Anything else by wire is refused: its status says input not used , with a warning once per deploy; the receiver’s topics by wire (an MQTT in node) are refused the same way."
 },
 {
  "title": "zigbee2mqtt heating",
  "section": "Requests",
  "description": "A request to one channel, as the heating request contract has it, from the heating or hot water node’s control",
  "url": "node-z2m-heating.html#requests",
  "text": "A request to one channel, as the heating request contract has it, from the heating or hot water node’s controls (their second output), or from a flow: msg.heating = {kind: \"request\", channel: \"heat\" or \"water\", id, generation, …} with one of these. Each is one <base>/<name>/set of the channel’s properties as Zigbee2MQTT documents them for a dual-channel receiver, suffixed with the channel (shown here for heat ): Requests and what each sets Request Sets Confirmed when read back mode: \"auto\" {system_mode_heat: \"heat\", temperature_setpoint_hold_heat: 0, temperature_setpoint_hold_duration_heat: 0} : the receiver’s own schedule. Heat with the hold off follows it; system_mode auto doesn’t on this kind of receiver (it was seen to read back auto while holding its setpoint at 1 °C through a scheduled slot), so it isn’t written. Mode heat , hold off. A read-back of auto doesn’t confirm it. mode: \"heat\" , setpointC {system_mode_heat: \"heat\", temperature_setpoint_hold_heat: 1, occupied_heating_setpoint_heat: 20.5} . Without setpointC , the receiver’s own while it holds a real one (5 to 32 °C), else refused. On the water channel, no setpoint. Mode heat , hold on, and the setpoint mode: \"off\" {system_mode_heat: \"off\", temperature_setpoint_hold_heat: 0} Mode off , hold off setpointC (heat only) {occupied_heating_setpoint_heat: 21} : 5 to 32 °C, in half degrees The setpoint boost: {minutes, setpointC} {system_mode_heat: \"emergency_heating\", temperature_setpoint_hold_heat: 1, temperature_setpoint_hold_duration_heat: 30} , then occupied_heating_setpoint_heat if setpointC is given (heat only), after the duration. 1 to 360 minutes. Mode emergency_heating , hold on, and with setpointC , that setpoint held for 10 s (see a setpoint kept ). Its minutes left are reported as read back, which a receiver may give as null : never assumed. hold: {setpointC, until} (heat only) A boost to until : {system_mode_heat: \"emergency_heating\", temperature_setpoint_hold_heat: 1, temperature_setpoint_hold_duration_heat: 270, occupied_heating_setpoint_heat: 22} , its minutes the time to until rounded up, at most 360. Refused when until has passed or is more than 360 minutes off. The receiver may end it sooner, at its own next schedule change. Mode emergency_heating , hold on, and its setpoint, held for 10 s (see a setpoint kept ) endBoost: true The mode it had before the boost, as above, which clears the hold: auto (the schedule) if it was on the schedule, or manual heat at its setpoint if it was in heat, whether a person set that or a request did. Refused when there’s no boost, or its mode before isn’t known. As that mode Written in order, the duration before the setpoint. Zigbee2MQTT writes a set’s properties in the order they’re given. A boost or a hold gives its duration before its setpoint: with the setpoint first, this kind of receiver was seen to drop a half-degree boost setpoint to its base within about 5 s, so the boost never heated; with the duration first it holds. A boost or hold is still confirmed only once its setpoint has held for 10 s, so one the receiver drops is a visible failure. Confirmed from a fresh read-back : it reads the properties back with a /get every 5 s, and judges what the receiver said after each read-back went. Zigbee2MQTT repeats its cached state, and echoes what was just set, in every message, so nothing heard before a read-back counts. Bounded : not confirmed in 30 s, it’s sent again, 3 times in all, then failed: setpoint-not-kept when a boost’s or hold’s mode and hold read back but its setpoint didn’t stay, duration-differs when its minutes left aren’t those asked, read-back-differs for anything else, or no-read-back when the receiver never answered. A setpoint kept : a boost or hold with a setpoint is confirmed only once that setpoint has read back and held for 10 s, two read-backs past the first match. A receiver of this kind was seen taking a boost’s setpoint, reading it back, and going back to its schedule’s 1 °C off about 5 s later with the boost’s mode and minutes kept: a boost that heats nothing. A match that drops starts the wait again. A boost with no setpoint (hot water’s) is confirmed by its mode and hold, at once. Never into off : a boost or hold while the channel is off is refused (boost needs the channel on: it’s off), and nothing is sent: a boost written while off was seen never to end on this kind of receiver. Ask for a mode first. So is one asked before the receiver’s first reading, when its mode isn’t known yet (the channel’s mode isn’t known yet: wait for a reading): it may be off. Hot water, exactly 60 minutes : a hot water boost of any other length is refused (this receiver boosts hot water for exactly 60 minutes), and nothing is sent. Boosts of 30, 90 and 120 minutes were seen echoed, then reading back 59: the receiver carries out 60 minutes whatever is written. The heating channel takes any length. Its minutes, as asked : where a boost’s or hold’s minutes left read back (a number, not null or 0), they must be within 2 of those asked (they count down); other minutes fail it, duration-differs , rather than confirm a length the receiver doesn’t run. Never for ever : no request writes a hold duration but a boost’s 1 to 360 minutes, or auto’s 0 (the hold stopped), never 65535 (indefinite). Read back as the app shows it : heat with the hold off is auto (the schedule), heat with the hold on is heat, and emergency_heating a boost, as displayMode says. Ending a boost goes back to that: to auto after a boost from the schedule, to heat (with its setpoint) after one from a manual heat. Generations : generation is a whole number, 1 or more. A newer one supersedes the request in hand; an older one, or another with the same generation, is refused; the same request again is ignored. A request in hand is kept across a restart and carries on, unless its deadline passed while Node-RED was down: then it’s dropped, never sent late, with a failed result ( Node-RED was down ), sent just after it starts, once the flow’s other nodes exist. A hold or boost sent again has its minutes worked out from its end, so it never runs past it; once its end has come it isn’t sent again. Refused : a request that isn’t valid sends nothing: its status says request refused , with a warning once per deploy, and a refused result goes out with the reason. One path : once wired, disable or hide the receiver’s own Zigbee2MQTT climate entity in Home Assistant, so only this node commands the receiver. What becomes of each goes out on the channel’s output: msg.heating = {kind: \"result\", channel, id, generation, request, outcome, reason, origin, requestReason, ask, attempt, observed, observedAt} (who asked and why, carried from the request; see the contract ), outcome one of sent , retry , confirmed , failed , superseded or refused ; request says it in words ( boost 30 min ), and observed is the channel as read back ( mode , hold , holdDurationMin , setpointC , displayMode , boost , boostMinutesLeft ). msg.payload is the outcome."
 },
 {
  "title": "zigbee2mqtt heating",
  "section": "Outputs",
  "description": "Two output ports Port Message 1 · Heating msg.heating = {kind: \"observed\", channel: \"heat\", temperatureC, setp",
  "url": "node-z2m-heating.html#outputs",
  "text": "Two output ports Port Message 1 · Heating msg.heating = {kind: \"observed\", channel: \"heat\", temperatureC, setpointC, targetOff, mode, running, observedAt} , on each change and the first after each start. A setpoint below the 5 °C the receiver can be set to (it reports 1 °C for off, as in a schedule’s off period) is said as its off: setpointC: null , targetOff: true (see the neutral target ); targetOff is false beside a setpoint, null while unknown. No node downstream sees 1 °C. mode is Zigbee2MQTT’s system_mode as it says it (such as heat , auto or off ); running is true unless its running_state is idle ; a field not yet reported is null . msg.payload is running , msg.topic the friendly name. A report that changed nothing: {kind: \"reported\", channel: \"heat\", observedAt} , so a consumer knows it’s still reporting. Availability: {kind: \"availability\", channel: \"heat\", online, observedAt} . 2 · Hot water The same for channel: \"water\" . Each output also carries the results of its channel’s requests. Hold, boost and the displayed mode. An observed reading also carries hold and holdDurationMin , the receiver’s temperature_setpoint_hold_<channel> and temperature_setpoint_hold_duration_<channel> (read only when Zigbee2MQTT lists them as readable), and three fields from them. mode stays the receiver’s own, never relabelled. Derived fields Field Value displayMode As the receiver’s own app shows it: off when mode is off ; heat while it boosts ( emergency_heating ) or holds; auto when it doesn’t hold. null when the mode is unknown, or, outside off and a boost, the hold is. boost Whether mode is emergency_heating ; null when the mode is unknown. boostMinutesLeft The hold duration when it is a number from 1 to 360; null otherwise (0, longer, or the receiver’s “for ever”). The water channel’s temperatureC is the receiver’s own nominal value, not the cylinder’s. When it was last heard. Observed and reported readings carry lastSeenAt : Zigbee2MQTT’s last_seen , when it last heard the receiver, if that setting is on (an ISO date or epoch ms, given as ISO); otherwise null . Zigbee2MQTT sends the whole cached state in each message, and may send it again when it starts, so lastSeenAt is what tells a real report from a cached one. Its schedule. The receiver’s weekly schedule ( weekly_schedule_<channel> : {days, transitions: [{heating_setpoint, time}]} , time in minutes from midnight; it may come one day a message) is kept day by day, and what it says at local time goes on the channel’s output as a neutral schedule reading whenever that changes: when a schedule arrives, and at each change and at midnight on the node’s own timer. msg.heating · a schedule reading {kind: \"schedule\", channel: \"heat\", currentSetpointC: 21, currentOff: false, nextSetpointC: null, nextOff: true, nextChangeAt: \"2026-12-22T22:00:00.000Z\", week: {source: \"receiver\", days: [{day: \"monday\", steps: [{from: \"00:00\", setpointC: null, off: true}, …]}, …], readAt: \"…\"}, observedAt: \"…\"} Its schedule read, never written. A week known only from what the receiver chose to report can stay incomplete for good, after a context loss or on a new install. So the node reads it, with a /get of weekly_schedule_<channel> : on start, once the receiver is online, for each channel whose week is incomplete (once a start); and daily, a day after it was last read, spread by up to an hour so receivers and channels don’t all ask at once, to catch changes made on the receiver. Never while it’s offline, and never more than once an hour a channel, whether or not it answers. week is the channel’s whole 7-day schedule as last read (see a channel’s week ): Monday first, every day from \"00:00\" carried over from the day before, a 1 °C step off with no setpoint, and on the water channel each step on or off with no setpoint. It is null until every day has been read. Read-only: nothing is written to the receiver. A step at 1 °C, the receiver’s off, is said as off: its setpoint null and currentOff or nextOff true; nextChangeAt still says when. Before today’s first change, the current setpoint is yesterday’s last; with nothing for tomorrow, the next change is null ; with no schedule for today, all three are null . msg.payload is currentSetpointC ."
 },
 {
  "title": "zigbee2mqtt heating",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-z2m-heating.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node, the one Zigbee2MQTT uses. Base topic baseTopic · string zigbee2mqtt Zigbee2MQTT’s base topic, unless changed in its settings. Friendly name friendlyName · string Empty Required: the receiver’s name in Zigbee2MQTT."
 },
 {
  "title": "zigbee2mqtt heating",
  "section": "Status",
  "description": "The heating’s reading, then how often the receiver has reported since this start: heat on 19.5°C → 20°C · wate",
  "url": "node-z2m-heating.html#status",
  "text": "The heating’s reading, then how often the receiver has reported since this start: heat on 19.5°C → 20°C · water off · last 12:04 · typical 5m, longest 22m . Typical is the middle gap between its reports, longest the longest. offline when Zigbee2MQTT marks it so; waiting for a report before its first."
 },
 {
  "title": "Shelly Gen1 temperature",
  "description": "What it reads, what it sends, and what it ignores: one DS18B20 probe on a Shelly Gen1 device’s temperature add-on, as a temperature reading, read-only.",
  "url": "node-shelly-gen1-temperature.html",
  "text": "What it reads, what it sends, and what it ignores: one DS18B20 probe on a Shelly Gen1 device’s temperature add-on, as a temperature reading, read-only."
 },
 {
  "title": "Shelly Gen1 temperature",
  "section": "A probe’s temperature, read-only.",
  "description": "Reads one DS18B20 probe on a Shelly Gen1 device’s temperature add-on, over MQTT through its Broker, and sends ",
  "url": "node-shelly-gen1-temperature.html#summary",
  "text": "Reads one DS18B20 probe on a Shelly Gen1 device’s temperature add-on, over MQTT through its Broker, and sends it as the readings contract ’s temperature. Wire it into a hot water node for the cylinder’s own temperature. It never publishes, and never reads the device’s relay or input. In the palette it is shelly gen1 temperature under home devices ."
 },
 {
  "title": "Shelly Gen1 temperature",
  "section": "What it reads",
  "description": "A probe by index , on shellies/<id>/ext_temperature/<n> : its °C as text, at each of the device’s updates. Or ",
  "url": "node-shelly-gen1-temperature.html#reads",
  "text": "A probe by index , on shellies/<id>/ext_temperature/<n> : its °C as text, at each of the device’s updates. Or a probe by hardware ID , from shellies/<id>/ext_temperatures : {\"<n>\": {\"hwID\": \"…\", \"tC\": …}} , so it follows the probe wherever it’s plugged in. Availability , on shellies/<id>/online : true or false , retained by the device as its last will. It subscribes to nothing else: not ext_temperature_f (°F), not relay , not input ."
 },
 {
  "title": "Shelly Gen1 temperature",
  "section": "Outputs",
  "description": "One output port Port Message 1 At each reading: {source: \"temperature\", payload, unit, observedAt} in its Unit",
  "url": "node-shelly-gen1-temperature.html#outputs",
  "text": "One output port Port Message 1 At each reading: {source: \"temperature\", payload, unit, observedAt} in its Unit ( celsius or fahrenheit ); observedAt is when it arrived, as a Gen1 reading carries no time of its own. On availability: {source: \"temperature\", payload: null, available, observedAt} . msg.topic is the MQTT id."
 },
 {
  "title": "Shelly Gen1 temperature",
  "section": "Ignored and refused",
  "description": "A retained reading is from before, so it isn’t passed on; the device’s next update brings a fresh one. Until t",
  "url": "node-shelly-gen1-temperature.html#refused",
  "text": "A retained reading is from before, so it isn’t passed on; the device’s next update brings a fresh one. Until then it is waiting, not showing an old value as current. A reading that isn’t a number , or a hardware ID the device doesn’t list , is refused: its status says so, with a warning once per deploy. Input isn’t used: it reads the device itself."
 },
 {
  "title": "Shelly Gen1 temperature",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-shelly-gen1-temperature.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, on the broker the device’s MQTT is set to. Required. MQTT id deviceId · string Empty The device’s MQTT id, as in shellies/<id>/… : its own (such as shelly1-0123ab ) or a custom one, which may have several levels (such as house/boiler/probe , topics shellies/house/boiler/probe/… ). No + , # , spaces or empty levels (a leading, trailing or doubled / ). Required. Probe probe · string 0 Its index on the add-on, 0 to 4 , or its 16-character hardware ID. Unit unit · enum celsius What it sends and shows: celsius or fahrenheit . It always reads the probe’s °C, the one value both its topics give ( ext_temperatures has no °F), and converts it with the readings contract’s shared conversion. A node saved before 7.8 reads as celsius."
 },
 {
  "title": "Shelly Gen1 temperature",
  "section": "Status",
  "description": "50.6°C at 12:04 (green; 123.08°F at 12:04 in fahrenheit); offline · last 50.6°C at 12:04 (red ring) while the ",
  "url": "node-shelly-gen1-temperature.html#status",
  "text": "50.6°C at 12:04 (green; 123.08°F at 12:04 in fahrenheit); offline · last 50.6°C at 12:04 (red ring) while the device is offline; waiting for a reading (grey ring) until the first since start."
 },
 {
  "title": "Shelly Gen1 temperature",
  "section": "Gen2 and Plus",
  "description": "A Gen2 or Plus device’s add-on reports its probes as temperature:100 and on, in its own status messages. This ",
  "url": "node-shelly-gen1-temperature.html#later",
  "text": "A Gen2 or Plus device’s add-on reports its probes as temperature:100 and on, in its own status messages. This node reads Gen1 only."
 },
 {
  "title": "Awair Element",
  "description": "What it reads, what it sends, and what happens when it can’t be read: an Awair Element air quality monitor over its own Local API, as readings, read-only.",
  "url": "node-awair-element.html",
  "text": "What it reads, what it sends, and what happens when it can’t be read: an Awair Element air quality monitor over its own Local API, as readings, read-only."
 },
 {
  "title": "Awair Element",
  "section": "The air, read locally.",
  "description": "Reads an Awair Element over its own Local API , with no cloud and no Home Assistant, and sends each measuremen",
  "url": "node-awair-element.html#summary",
  "text": "Reads an Awair Element over its own Local API , with no cloud and no Home Assistant, and sends each measurement as a readings contract reading. It is read-only : it only ever GETs http://<host>/air-data/latest . Turn the Local API on in the Awair app: Awair+ → Awair APIs → Local API . In the palette it is awair element under home devices ."
 },
 {
  "title": "Awair Element",
  "section": "Outputs",
  "description": "One message per measurement, each {source, payload, unit, observedAt} , observedAt being the Awair’s own time ",
  "url": "node-awair-element.html#outputs",
  "text": "One message per measurement, each {source, payload, unit, observedAt} , observedAt being the Awair’s own time for the sample (its timestamp , UTC). msg.topic is its host. A measurement the Awair doesn’t report isn’t sent; the same sample read twice isn’t sent again. Measurements source unit From temperature celsius (°C) temp humidity percent (%) humid , relative co2 ppm co2 voc ppb voc , total volatile organic compounds pm25 microgram-per-cubic-metre (µg/m³) pm25 air-quality-score score (/100) score , Awair’s 0 to 100, higher is better Its other keys aren’t sent: estimates the Awair derives rather than measures ( pm10_est , co2_est ), which a reading has no way to mark as estimated; raw and baseline values; and dew point and absolute humidity, which follow from the temperature and humidity."
 },
 {
  "title": "Awair Element",
  "section": "When it can’t be read",
  "description": "A timeout (a read waits at most 5 seconds), an HTTP error , or an answer that isn’t its readings (no timestamp",
  "url": "node-awair-element.html#unavailable",
  "text": "A timeout (a read waits at most 5 seconds), an HTTP error , or an answer that isn’t its readings (no timestamp or no measurement): once, for each measurement it was sending, {source, payload: null, available: false} . Its status says why, it warns once per deploy, and it keeps polling. When it answers again : available: true for each measurement, then its readings. An answer that isn’t its readings is also said on its status: is the Local API on?"
 },
 {
  "title": "Awair Element",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-awair-element.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Host host · string Empty The Awair’s IP address or name, host or host:port . Required. Poll every pollSeconds · number 60 Seconds between reads, 10 or more. The next read is set after the last one ends, so two never overlap."
 },
 {
  "title": "Awair Element",
  "section": "Status",
  "description": "21.4°C · 45% · CO₂ 612 ppm at 12:04 (green); unavailable: timeout or unavailable: http_500 (red ring); waiting",
  "url": "node-awair-element.html#status",
  "text": "21.4°C · 45% · CO₂ 612 ppm at 12:04 (green); unavailable: timeout or unavailable: http_500 (red ring); waiting for a reading (grey ring) until the first."
 },
 {
  "title": "zigbee2mqtt network health",
  "description": "What it reads, its health readings and its settings: every device on a Zigbee2MQTT network, online or not, and its battery, by listening only.",
  "url": "node-z2m-network-health.html",
  "text": "What it reads, its health readings and its settings: every device on a Zigbee2MQTT network, online or not, and its battery, by listening only."
 },
 {
  "title": "zigbee2mqtt network health",
  "section": "Every device. Listening only.",
  "description": "Reads every device on a Zigbee2MQTT network and says, for each, whether it’s online and how its battery is, as",
  "url": "node-z2m-network-health.html#summary",
  "text": "Reads every device on a Zigbee2MQTT network and says, for each, whether it’s online and how its battery is, as neutral msg.health readings for whatever judges them. One node per Zigbee2MQTT. In the palette it is zigbee2mqtt network health under home devices . It only listens, through Node-RED’s MQTT broker node: it publishes nothing, ever. It never asks a device for its state, so it never wakes a battery device and never switches a plug."
 },
 {
  "title": "zigbee2mqtt network health",
  "section": "What it reads",
  "description": "The device list , <base>/bridge/devices , which Zigbee2MQTT retains and republishes on any change. The coordin",
  "url": "node-z2m-network-health.html#reads",
  "text": "The device list , <base>/bridge/devices , which Zigbee2MQTT retains and republishes on any change. The coordinator and devices disabled in Zigbee2MQTT are left out; groups aren’t in the list. Availability , exactly each listed device’s <base>/<name>/availability : {\"state\": \"online\"} or \"offline\" , or plain text from older versions. It needs Zigbee2MQTT’s availability feature on; without it nothing says online or offline, and the status says so. Zigbee2MQTT marks a device offline after its own timeout: by default 10 minutes for mains devices and 25 hours for battery ones. Battery , from the state topic of battery devices only: battery , a percentage, or battery_low where that’s all a device reports. A voltage alone isn’t used. Zigbee2MQTT doesn’t retain it, so after a restart a battery is unknown until the device next reports. Renames : a device is known by its IEEE address, so a rename in Zigbee2MQTT changes only its name; it follows the new topics."
 },
 {
  "title": "zigbee2mqtt network health",
  "section": "Inputs",
  "description": "None used. A message by wire is refused: its status says input not used , with a warning once per deploy. Zigb",
  "url": "node-z2m-network-health.html#inputs",
  "text": "None used. A message by wire is refused: its status says input not used , with a warning once per deploy. Zigbee2MQTT’s topics by wire (an MQTT in node) are refused the same way: it reads them itself."
 },
 {
  "title": "zigbee2mqtt network health",
  "section": "Outputs",
  "description": "One output port Port Message 1 For each change, msg.health = {kind: \"device\", id, ieee, name, batteryPowered, ",
  "url": "node-z2m-network-health.html#outputs",
  "text": "One output port Port Message 1 For each change, msg.health = {kind: \"device\", id, ieee, name, batteryPowered, online, battery, batteryLow, observedAt} . id is zigbee:<IEEE address> ; name , the current friendly name, is also msg.topic . online is true , false or null (not reported yet), also msg.payload . battery is a percentage or null ; batteryLow is Zigbee2MQTT’s battery_low or null . A device removed or disabled in Zigbee2MQTT: msg.health = {kind: \"removed\", id, ieee, name, observedAt} ."
 },
 {
  "title": "zigbee2mqtt network health",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-z2m-network-health.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node Zigbee2MQTT uses, through which it subscribes. Without one it is an invalid configuration. Base topic baseTopic · string zigbee2mqtt Zigbee2MQTT’s base topic. Must not be empty or contain + or # ."
 },
 {
  "title": "zigbee2mqtt network health",
  "section": "Status",
  "description": "A summary: 24 devices · 2 offline · 1 battery low , red with any offline, yellow with a low battery (below 15%",
  "url": "node-z2m-network-health.html#status",
  "text": "A summary: 24 devices · 2 offline · 1 battery low , red with any offline, yellow with a low battery (below 15% or battery_low ), green otherwise; no availability: is Zigbee2MQTT’s availability on? while no device has said online or offline; waiting for bridge/devices before the list arrives."
 },
 {
  "title": "Shelly switch",
  "description": "Message shapes, output ports, modes and settings for the adapter for one switch channel of a Shelly Gen2-or-later relay, over the device’s own MQTT API.",
  "url": "node-shelly-switch.html",
  "text": "Message shapes, output ports, modes and settings for the adapter for one switch channel of a Shelly Gen2-or-later relay, over the device’s own MQTT API."
 },
 {
  "title": "Shelly switch",
  "section": "One switch channel, used as the device is set up",
  "description": "The shelly switch node (type home-device-shelly-switch ; canvas label: its name, or “shelly switch”) connects ",
  "url": "node-shelly-switch.html#summary",
  "text": "The shelly switch node (type home-device-shelly-switch ; canvas label: its name, or “shelly switch”) connects one switch channel of a Shelly Gen2-or-later relay. It reads the device’s own configuration for the channel and works in one of two ways: detached , where the wall switch’s presses go to a switch lighting policy and the relay keeps smart bulbs powered, or relay , where the relay is the light. With a Target , the relay is a room light in either mode, and the node is its adapter on the neutral light contract : the room switches the relay, and sees its state (see As a room light ). It subscribes to its device’s topics and publishes on them itself, through its Broker , which it requires. No function nodes, no Home Assistant and no HTTP. Looking for wiring? Follow Wire a shelly switch , then the wall switches guide for the switch policy. The devices: Shelly’s Gen2+ device documentation (each device’s components and MQTT)."
 },
 {
  "title": "Shelly switch",
  "section": "Inputs",
  "description": "Input messages From Message Effect The broker, on <prefix>/# Device topics (see device topics ) Configuration ",
  "url": "node-shelly-switch.html#inputs",
  "text": "Input messages From Message Effect The broker, on <prefix>/# Device topics (see device topics ) Configuration replies, status, change notifications, button events and availability; with a Target, also commands on the relay’s command topic. Room controller, output 1 (with a Target) msg.light = {kind: \"command\", target, state, …} or {kind: \"observe\", target} For its own Target only: on or off to the relay, or status_update to have it report. Others are ignored, so one wire can feed every light’s node. Relay mode only msg.switchCommand = {power: \"on\" | \"off\"} Switches the relay. Refused in detached mode, before the mode is known, and while the device is offline; any other power is ignored. msg.status from a Status node Any Not acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node."
 },
 {
  "title": "Shelly switch",
  "section": "Outputs",
  "description": "Two output ports Port Message Connect to 1 · Switch messages or relay state Detached: msg.source messages; rel",
  "url": "node-shelly-switch.html#outputs",
  "text": "Two output ports Port Message Connect to 1 · Switch messages or relay state Detached: msg.source messages; relay: msg.switchState (see Mode ) Detached: a switch lighting policy , whose intents go to the room controller. Relay: no node of this package reads that state; with a Target, the room reads its readings output instead. 2 · To the room (with a Target) msg.light readings: observed , external , skipped , sent , availability The room lighting controller’s input. Readings are timed ( observedAt ) when they arrive."
 },
 {
  "title": "Shelly switch",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-shelly-switch.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, required: without one the node is an invalid configuration. The node subscribes to its device’s topics ( <prefix>/# ) and publishes on them itself, so no MQTT in, MQTT out or Status node goes around it. A device message wired into its input (an MQTT in left wired in) isn’t acted on, so nothing is doubled, and the node says so (see By wire ). Its own commands come back through its subscription, so it still tells them from someone else’s. Opening and saving the node offers the first broker in your flows. MQTT topic prefix topicPrefix · string Empty Required. The device’s topic prefix: its device ID unless a custom prefix is set on the device. It cannot contain + or # . Switch ID channel · number 0 0 , or the number of another switch on a device with more than one. Use one node per switch. Mode mode · enum auto auto (“As the device is set up”) reads the device’s configuration; detached or relay override it, and are needed when it can’t be read. Target target · string Empty Optional. The room’s id for the light the relay is, in the room controller’s Targets JSON, marked \"onOffOnly\": true . Set, the node is that light’s adapter in either mode. Empty, the relay isn’t a room light, as before. On the device, MQTT must be on with Enable MQTT Control and RPC status notifications (both the default)."
 },
 {
  "title": "Shelly switch",
  "section": "Mode",
  "description": "With auto , the device’s in_mode for switch:<id> decides: detached means detached, and every other mode (follo",
  "url": "node-shelly-switch.html#mode",
  "text": "With auto , the device’s in_mode for switch:<id> decides: detached means detached, and every other mode (follow, flip, momentary and the rest) means relay. The input’s type (switch or button) decides what detached mode emits. What each mode emits on output 1 Mode Event Message Detached, switch-type input Input on or off msg.source = \"switch\" , msg.payload = {state} ; every reading from the device’s whole status carries baseline: true , while a change notification does not Detached, button-type input single_push , double_push , long_push msg.source = \"switch-action\" , msg.payload = {action} with single , double or long . The switch policy acts on single and double; long is passed on for later use. Other events are ignored. Detached Device offline or online msg.source = \"switch-availability\" , msg.payload \"online\" or \"offline\" Relay Relay output reported msg.switchState = {kind: \"observed\", on, person, observedAt} ; person is true when the device names its own input as the source of the change Relay Device offline or online msg.switchState = {kind: \"availability\", online} In detached mode without a Target, the relay is never switched from here. If it reports off, the status warns that the bulbs have lost power."
 },
 {
  "title": "Shelly switch",
  "section": "As a room light",
  "description": "With a Target , the relay is that room light, whether the device is detached (the wall switch’s presses still ",
  "url": "node-shelly-switch.html#room-light",
  "text": "With a Target , the relay is that room light, whether the device is detached (the wall switch’s presses still go to the switch policy, and the room switches the relay) or not (the relay follows the switch, and the room can switch it too). The node speaks the room’s neutral light contract, like the zigbee2mqtt light : Commands: the room’s ON or OFF for its Target becomes on or off on <prefix>/command/switch:<id> . A relay has no brightness, colour or fade, so those are left out: mark the target \"onOffOnly\": true , and the room never sends them. An observe becomes status_update there. A restyle of a relay already on is answered skipped . Readings on output 2: observed with the relay’s output ( fields: [] ; showsLast when it matches the last command sent), each time it reports. A person’s change: external when the relay’s output changes with none of this node’s commands pending (a person at a switch the relay follows, the Shelly app), or when someone else’s on , off or toggle appears on the relay’s command topic. Its own commands’ echoes there are recognised as its own. The room may take an external change as a person’s. Availability: {kind: \"availability\", target, online} , shown by the room, never acted on. msg.switchState and msg.switchCommand in relay mode work as before, for flows that use them."
 },
 {
  "title": "Shelly switch",
  "section": "Device topics and payloads",
  "description": "Topics sent and read Topic Direction Payload <prefix>/rpc Published {\"id\": <n>, \"src\": \"<prefix>/home-automati",
  "url": "node-shelly-switch.html#device-topics",
  "text": "Topics sent and read Topic Direction Payload <prefix>/rpc Published {\"id\": <n>, \"src\": \"<prefix>/home-automation-switch-<id>\", \"method\": \"Shelly.GetConfig\"} <prefix>/command Published status_update : the device publishes its whole status <prefix>/command/switch:<id> Published (relay mode, or with a Target); read with a Target on or off , or status_update for an observe. Read: its own commands’ echoes, and anyone else’s on , off or toggle . <prefix>/home-automation-switch-<id>/rpc Read The configuration reply: switch:<id> ( in_mode , input_id ) and its input:<n> ( type ). Replies to other requests are ignored. <prefix>/status Read The whole status: the baseline for the relay and the input. <prefix>/status/switch:<id> Read The relay’s status. <prefix>/events/rpc Read NotifyStatus for the relay or input, and NotifyEvent button events. <prefix>/online Read true or false . The reply is addressed under the device’s prefix, so the node’s subscription on <prefix>/# receives it."
 },
 {
  "title": "Shelly switch",
  "section": "Startup and availability",
  "description": "Each time the broker connects, and whenever the device comes back online, the node sends Shelly.GetConfig and ",
  "url": "node-shelly-switch.html#availability",
  "text": "Each time the broker connects, and whenever the device comes back online, the node sends Shelly.GetConfig and status_update . If no configuration arrives within 10 seconds, a configuration read earlier is kept; if none was read, it is taken as unreadable, and with Mode on auto nothing is passed on until Mode says how. Offline and online are passed on as shown under Mode , and relay commands are refused while offline."
 },
 {
  "title": "Shelly switch",
  "section": "Status",
  "description": "reading the device’s configuration (grey ring) while the request is out. configuration unreadable: set Mode (r",
  "url": "node-shelly-switch.html#status",
  "text": "reading the device’s configuration (grey ring) while the request is out. configuration unreadable: set Mode (red ring). The mode found, such as detached, switch input (green). With Mode set, it reads detached (set) or relay (set) , followed by what the device says, if read. Relay mode adds the relay state: · on or · off ; with a Target, the light’s: · hall on . Detached, without a Target, with the relay off adds · relay off: bulbs unpowered (yellow ring). offline (grey ring). invalid configuration (red ring): a setting is missing or unusable, including a Broker that isn’t in the flows; the reason is in the log."
 },
 {
  "title": "Shelly switch",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-shelly-switch.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Shelly cover",
  "description": "Message shapes, output ports and settings for the adapter between a cover controller and a Shelly Gen2-or-later device in cover mode, over the device’s own MQTT API.",
  "url": "node-shelly-cover.html",
  "text": "Message shapes, output ports and settings for the adapter between a cover controller and a Shelly Gen2-or-later device in cover mode, over the device’s own MQTT API."
 },
 {
  "title": "Shelly cover",
  "section": "Neutral commands in, Shelly MQTT out",
  "description": "The shelly cover node (type home-device-shelly-cover ; canvas label: its name, or “shelly cover”) translates a",
  "url": "node-shelly-cover.html#summary",
  "text": "The shelly cover node (type home-device-shelly-cover ; canvas label: its name, or “shelly cover”) translates a cover controller’s neutral commands into the device’s MQTT control commands, and the device’s status reports into neutral cover readings. It subscribes to its device’s topics and publishes on them itself, through its Broker , which it requires. No function nodes, no Home Assistant and no HTTP. Looking for wiring? Follow Wire a shelly cover , then Wire a cover for the controller side. The devices: Shelly’s Gen2+ device documentation (each device’s components and MQTT)."
 },
 {
  "title": "Shelly cover",
  "section": "Inputs",
  "description": "One input takes both the controller’s commands and the device’s MQTT messages. Anything else is ignored. Input",
  "url": "node-shelly-cover.html#inputs",
  "text": "One input takes both the controller’s commands and the device’s MQTT messages. Anything else is ignored. Input messages From Message Effect Cover controller, output 1 msg.cover_command = {operation, position, generation, …} set_position , open , close , stop and observe are translated (see device topics ); open and close come from an open, close and stop only controller. A display controller ’s device output, for its screen msg.cover_command = {operation, position, generation, …} As above, and also open and close : the device’s own, which run to the end of travel. A cover controller with Cover set to open, close and stop only , output 1 msg.cover_command : open , close , stop , observe Sent as the device’s own commands. The controller confirms each move from the end state the device reports. The cover must be calibrated: one whose status shows it isn’t is refused at once with not-calibrated , and nothing moves, as it would report no position to confirm a move by (below). The broker, on <prefix>/# <prefix>/status/cover:<id> The cover’s full status: a new reading. The broker <prefix>/events/rpc NotifyStatus changes for this cover are laid over the last full status; NotifyFullStatus replaces it. Only a change of position, state or calibration makes a new reading. The broker <prefix>/online true or false : availability."
 },
 {
  "title": "Shelly cover",
  "section": "Outputs",
  "description": "One output port Port Message Connect to 1 · To the cover controller msg.cover = {kind: \"observed\", position, m",
  "url": "node-shelly-cover.html#outputs",
  "text": "One output port Port Message Connect to 1 · To the cover controller msg.cover = {kind: \"observed\", position, motion, state, observedAt} ( state , \"open\" or \"closed\" , only when the device reports that end state), {kind: \"availability\", online} or {kind: \"command_result\", generation, ok: false, reason} The cover controller’s input. Position runs 0 (closed) to 100 (open), as the controller’s does; set Invert positions on the controller if yours runs the other way. Motion is opening , closing or stopped (the device’s open , closed and stopped all read as stopped). observedAt is when the message arrived, never the device’s own clock."
 },
 {
  "title": "Shelly cover",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-shelly-cover.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, required: without one the node is an invalid configuration. The node subscribes to its device’s topics ( <prefix>/# ) and publishes on them itself, so no MQTT in, MQTT out or Status node goes around it. A device message wired into its input (an MQTT in left wired in) isn’t acted on, so nothing is doubled, and the node says so (see By wire ). It reads its cover on each connect. Opening and saving the node offers the first broker in your flows. MQTT topic prefix topicPrefix · string Empty Required. The device’s topic prefix: its device ID unless a custom prefix is set on the device. It cannot contain + or # . Cover ID channel · number 0 0 , or 1 for a device’s second cover. On the device, MQTT must be on with Enable MQTT Control (the default), or it ignores the commands. RPC status notifications (also the default) report each change. Calibrate the cover on the device first."
 },
 {
  "title": "Shelly cover",
  "section": "Device topics and payloads",
  "description": "Topics sent and read Topic Direction Payload <prefix>/command/cover:<id> Published pos,<0-100> for set_positio",
  "url": "node-shelly-cover.html#device-topics",
  "text": "Topics sent and read Topic Direction Payload <prefix>/command/cover:<id> Published pos,<0-100> for set_position (rounded and clamped), stop for stop , open and close for those, status_update for observe . <prefix>/status/cover:<id> Read The cover’s full status JSON, including current_pos , state and pos_control . <prefix>/events/rpc Read NotifyStatus / NotifyFullStatus frames holding cover:<id> . <prefix>/online Read true or false . When only changes have arrived and none carries the position, the node sends status_update to get the full status first."
 },
 {
  "title": "Shelly cover",
  "section": "Availability",
  "description": "<prefix>/online becomes msg.cover = {kind: \"availability\", online} on its output. When the device comes back o",
  "url": "node-shelly-cover.html#availability",
  "text": "<prefix>/online becomes msg.cover = {kind: \"availability\", online} on its output. When the device comes back online, the node also sends status_update , since the cover may have moved while it was away."
 },
 {
  "title": "Shelly cover",
  "section": "Uncalibrated or unknown position",
  "description": "The node never makes up a position. A cover that is not calibrated ( pos_control false, or no current_pos in a",
  "url": "node-shelly-cover.html#calibration",
  "text": "The node never makes up a position. A cover that is not calibrated ( pos_control false, or no current_pos in a full status) or whose position is unknown ( current_pos null) fails the command in hand with {kind: \"command_result\", ok: false, reason} , reason not-calibrated or position-unknown . A set_position is not sent to an uncalibrated cover, which would refuse it. Reports while the device says calibrating are ignored. Calibrate the cover in the Shelly app. A Shelly calibrates only on a channel that meters power, so a cover on a channel without power metering can’t be calibrated, and can’t be driven by this node."
 },
 {
  "title": "Shelly cover",
  "section": "Status",
  "description": "waiting for the device (grey ring) until the first status arrives. <state> · <position>% (green), for example ",
  "url": "node-shelly-cover.html#status",
  "text": "waiting for the device (grey ring) until the first status arrives. <state> · <position>% (green), for example stopped · 60% ; ? stands for an unknown position. not calibrated: calibrate it in the Shelly app; that needs power metering (yellow). invalid configuration (red ring): a setting is missing or unusable, including a Broker that isn’t in the flows; the reason is in the log."
 },
 {
  "title": "Shelly cover",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-shelly-cover.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Shelly power",
  "description": "Message shapes, output port and settings for the adapter that reads the power a Shelly Gen2+ switch channel meters, for a display controller or a scene.",
  "url": "node-shelly-power.html",
  "text": "Message shapes, output port and settings for the adapter that reads the power a Shelly Gen2+ switch channel meters, for a display controller or a scene."
 },
 {
  "title": "Shelly power",
  "section": "A Shelly’s metered watts, for whatever judges them",
  "description": "The shelly power node (type home-device-shelly-power ; canvas label: its name, or “shelly power”) turns the po",
  "url": "node-shelly-power.html#summary",
  "text": "The shelly power node (type home-device-shelly-power ; canvas label: its name, or “shelly power”) turns the power a Shelly Gen2 or later switch channel meters (its apower ) into one neutral reading, msg.power , the same as a zigbee2mqtt power node’s. A display mode controller takes it as its projector’s power, judged with its own on and off watts, and a scene takes it for its End below . It subscribes through Node-RED’s MQTT broker node itself, over the device’s own MQTT API: no HTTP, no MQTT in, change or function nodes, and never Home Assistant. On the device, turn on MQTT, with its RPC status notifications. The devices: Shelly’s Gen2 Switch documentation . Looking for wiring? Follow Wire a sensor or a power meter , and projector power or Scenes ."
 },
 {
  "title": "Shelly power",
  "section": "Inputs",
  "description": "Input messages From Message Effect The broker <prefix>/status/switch:<id> : the switch’s full status Its apowe",
  "url": "node-shelly-power.html#inputs",
  "text": "Input messages From Message Effect The broker <prefix>/status/switch:<id> : the switch’s full status Its apower is a reading, changed or not: it answers a read. The broker <prefix>/events/rpc : NotifyStatus changes for switch:<id> A reading when apower changed. Shelly’s documentation doesn’t say a change of power alone is notified, so readings are asked for when needed. The broker <prefix>/online Shown on the status. A display controller’s device output, or your flow msg.power = {kind: \"read\"} Asks the device for the switch’s status: status_update on <prefix>/command/switch:<id> . It also asks each time the broker connects."
 },
 {
  "title": "Shelly power",
  "section": "Output",
  "description": "One output port Port Message Connect to 1 · Power readings msg.power = {kind: \"observed\", watts, observedAt} ,",
  "url": "node-shelly-power.html#outputs",
  "text": "One output port Port Message Connect to 1 · Power readings msg.power = {kind: \"observed\", watts, observedAt} , and msg.payload the watts A display controller’s input (its projector’s power), or a scene’s input (its End below). Fixed: watts only, from apower as a number of 0 or more; a channel that doesn’t meter sends nothing, with a trace. observedAt is when the status arrived. A retained status (kept by the broker) is an old one, so it is never passed on; the read on connect brings a fresh one."
 },
 {
  "title": "Shelly power",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-shelly-power.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node, the one the device uses. The node subscribes to exactly the switch’s status, the device’s events/rpc and online , and publishes its read requests on the switch’s command topic. MQTT topic prefix topicPrefix · string Empty Required. The device’s MQTT topic prefix: its device ID, such as shellyplus1pm-a8032ab12345 , unless one is set on the device. It cannot contain + or # . Switch ID channel · number 0 The switch channel it meters: 0 , or the number of another switch on a device with more than one."
 },
 {
  "title": "Shelly power",
  "section": "Status",
  "description": "waiting for the device (grey ring) until its first report. <watts> W (dot): green above 0, grey at 0. offline ",
  "url": "node-shelly-power.html#status",
  "text": "waiting for the device (grey ring) until its first report. <watts> W (dot): green above 0, grey at 0. offline (grey ring): the device reported itself unavailable. invalid configuration (red ring): a setting is missing or unusable, including no Broker; the reason is in the log."
 },
 {
  "title": "Shelly power",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-shelly-power.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "WLED",
  "description": "Message shapes, output port and settings for a WLED light strip as a light, on/off, for a backlighting controller.",
  "url": "node-wled.html",
  "text": "Message shapes, output port and settings for a WLED light strip as a light, on/off, for a backlighting controller."
 },
 {
  "title": "WLED",
  "section": "Backlight power through WLED’s own MQTT",
  "description": "The wled node (type home-device-wled ; canvas label: its name, its device topic, or “wled”) is a light on the ",
  "url": "node-wled.html#summary",
  "text": "The wled node (type home-device-wled ; canvas label: its name, its device topic, or “wled”) is a light on the light contract , on/off only, for its Target . A backlighting controller that drives a light with that Target sends it msg.light commands, which it turns into WLED’s ON or OFF ; WLED’s brightness reports come back as msg.light readings. A WLED light that isn’t a TV backlight, such as a Christmas tree, can instead be a room ’s light, on/off only ( \"onOffOnly\": true in its Targets), wired the same way. It talks to WLED through Node-RED’s MQTT broker node, with no MQTT in or out nodes, no function nodes, and never Home Assistant. The device: WLED (the WLED project’s documentation)."
 },
 {
  "title": "WLED",
  "section": "Inputs",
  "description": "Input messages From Message Effect Backlighting controller, output 1 msg.light = {kind: \"command\", target, sta",
  "url": "node-wled.html#inputs",
  "text": "Input messages From Message Effect Backlighting controller, output 1 msg.light = {kind: \"command\", target, state: \"ON\" | \"OFF\", id} For its Target: publishes ON or OFF on the device topic and answers {kind: \"command_result\", target, id, ok: true} ; while WLED is offline, publishes nothing and answers ok: false, reason: \"unavailable\" . Another target’s is ignored. Backlighting controller, output 1 msg.light = {kind: \"observe\", target} Answers with the last power WLED reported, while it is online. With no report since Node-RED started, it reads WLED over HTTP with a Host, or else answers when WLED next reports. Anything Anything but msg.light , such as msg.backlighting or msg.backlightingCommand Not acted on: by wire it takes msg.light only. The node warns once per deploy and shows input not used: send msg.light . The broker <device topic>/g , <device topic>/status Its readings and availability (see below). An MQTT in node wired to its input changes nothing."
 },
 {
  "title": "WLED",
  "section": "Output",
  "description": "One output port Port Message Connect to 1 · Light readings msg.light readings for its Target: observed , comma",
  "url": "node-wled.html#outputs",
  "text": "One output port Port Message Connect to 1 · Light readings msg.light readings for its Target: observed , command_result and availability (see As a light ). The backlighting controller’s input. It sends no msg.backlighting readings. observedAt is when the answer is given."
 },
 {
  "title": "WLED",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-wled.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node, the one WLED connects to. The node subscribes to exactly <device topic>/g and <device topic>/status , and publishes on the device topic. Device topic deviceTopic · string Empty Required. WLED’s Device Topic, from its Config → Sync Interfaces → MQTT (WLED’s own default is wled/ and its MAC address). It cannot contain + or # . Target target · string Empty Required. Its id in the light contract , as the backlighting controller’s Target names it: it takes msg.light for that target and says what it shows as msg.light readings (below). Empty is an invalid configuration. Host (optional) host · string Empty WLED’s address, a host name or IP address (port 80 unless given as host:port ). Set, an observe with no report since Node-RED started reads GET http://<host>/json/state (below). Empty: nothing is read over HTTP. On preset (optional) onPreset · string Empty A WLED preset id, 1 to 250 : turning on applies that preset, its colours and effect (a Christmas tree’s, say, or the TV backlight’s), as {\"on\": true, \"ps\": <id>} on the device topic’s /api , WLED’s JSON API over MQTT. Off is unchanged, and its status says the preset: on · preset 3 . Save the look as a preset in WLED first. Empty: plain ON ."
 },
 {
  "title": "WLED",
  "section": "How WLED is read",
  "description": "Power comes from the brightness WLED publishes on <device topic>/g after every change: 0 is off, anything else",
  "url": "node-wled.html#readings",
  "text": "Power comes from the brightness WLED publishes on <device topic>/g after every change: 0 is off, anything else on. Whose change isn’t said: WLED reports a change from its own app, a button or another system the same as one from this node. The backlighting controller judges a reading against what it wants, so a change it didn’t make is a manual change. Availability is online or offline on <device topic>/status . WLED’s documentation doesn’t describe this topic. On the firmware we tested, the broker holds a retained online for it, and WLED publishes online again, not retained, with each change. Until it reports, a command is sent; only offline refuses one. After a restart there is no reading until WLED next changes. On the firmware we tested, each change publishes /g , /c , /v and /status , none of them retained, and nothing reads its state on demand over MQTT: {\"v\":true} , or an {\"on\":true} that changes nothing, on <device topic>/api publishes nothing. So after a start with nothing saved, the theatre’s recovery gets no backlighting answer until then, unless Host is set. With a Host , an observe (as the backlighting controller sends for a refresh or the theatre’s recovery) that finds no report since Node-RED started reads WLED’s own local JSON API, GET http://<host>/json/state (WLED’s documented JSON API), and answers from it: off when on is false or bri is 0, on otherwise. MQTT reports stay the main path; once WLED has reported, nothing is read over HTTP. A report that arrives while the read is in flight wins. If the read fails (a timeout of 5 seconds, refused, or not WLED’s JSON), the observe goes unanswered as without a Host: the status shows HTTP read failed: <reason> , and a warning is logged once per deploy."
 },
 {
  "title": "WLED",
  "section": "As a light",
  "description": "The node speaks the light contract for its Target , on/off only (WLED’s brightness isn’t set or compared this ",
  "url": "node-wled.html#light",
  "text": "The node speaks the light contract for its Target , on/off only (WLED’s brightness isn’t set or compared this way): Commands : msg.light = {kind: \"command\", target, state: \"ON\" | \"OFF\", id} publishes ON or OFF , and is answered {kind: \"command_result\", target, id, ok: true} ; while WLED is offline it isn’t sent, and is answered ok: false, reason: \"unavailable\" . {kind: \"observe\", target} is answered from the last report (or, with no report yet and a Host, over HTTP). Readings : each report as {kind: \"observed\", target, on, fields: [], showsLast, observedAt} , with the id of the last command when it shows it; WLED’s availability as {kind: \"availability\", target, online} . They come out on its one output. A backlight isn’t a room light : wire it to the backlighting controller, not to a room."
 },
 {
  "title": "WLED",
  "section": "Status",
  "description": "waiting for the device (grey ring) until its first report. on (green dot) or off (grey dot). offline (grey rin",
  "url": "node-wled.html#status",
  "text": "waiting for the device (grey ring) until its first report. on (green dot) or off (grey dot). offline (grey ring): the device reported itself unavailable. waiting for the device · HTTP read failed: <reason> (yellow ring): with a Host, reading WLED’s state failed, such as timeout ; it is read again at the next observe. invalid configuration (red ring): a setting is missing or unusable, including no Broker or no Target; the reason is in the log. … · input not used: send msg.light , a note after its status: a message other than msg.light arrived, and wasn’t acted on."
 },
 {
  "title": "WLED",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-wled.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Everything Presence One",
  "description": "Message shapes, output ports and settings for the adapter between an Everything Presence One and a room's occupancy fusion and motion lighting policy.",
  "url": "node-everything-presence-one.html",
  "text": "Message shapes, output ports and settings for the adapter between an Everything Presence One and a room's occupancy fusion and motion lighting policy."
 },
 {
  "title": "Everything Presence One",
  "section": "Everything Presence One, as the room takes it",
  "description": "The everything presence one node (type home-device-everything-presence-one ; canvas label: its name, its devic",
  "url": "node-everything-presence-one.html#summary",
  "text": "The everything presence one node (type home-device-everything-presence-one ; canvas label: its name, its device, or “everything presence one”) turns an Everything Presence One’s PIR, mmWave radar and light sensor (Everything Smart Technology’s ESPHome presence sensor) into the messages occupancy fusion and the motion lighting policy take. It subscribes through Node-RED’s MQTT broker node itself: no MQTT in, change or function nodes, and never Home Assistant. Its entities are fixed for this device’s firmware; another ESPHome device gets its own node. The device: Everything Presence One (Everything Smart Technology’s documentation). Looking for wiring? Follow Motion and occupancy ."
 },
 {
  "title": "Everything Presence One",
  "section": "How it finds its entities",
  "description": "From the device’s own MQTT discovery first. ESPHome describes each entity, retained, on <discovery prefix>/<co",
  "url": "node-everything-presence-one.html#discovery",
  "text": "From the device’s own MQTT discovery first. ESPHome describes each entity, retained, on <discovery prefix>/<component>/<device>/<entity>/config , with its state topic and device class. The node takes binary sensors of class motion as motion, occupancy or presence as presence, and sensors of class illuminance as the light level, skipping any the device marks as disabled by default ( en: false ), and subscribes to the state topics they name, so a firmware that renames an entity, or a custom topic prefix, still works. Where discovery and the entity names below differ, discovery wins, and the difference is traced. The model must match: the model in the device’s discovery must be the Everything Presence One. Another model’s discovery is ignored, and the status says so. Without discovery , the node uses the entity names below. To turn it on, set mqtt: discovery: true in the device’s ESPHome configuration (ESPHome’s default; some device configurations turn it off) and flash it again. The status ends with discovered , preset , or preset: discovery is another model when the device’s discovery names a different model."
 },
 {
  "title": "Everything Presence One",
  "section": "What it reads without discovery",
  "description": "Entities Role Entity What it is Motion binary_sensor/pir The PIR: quick to see someone arrive. Presence binary",
  "url": "node-everything-presence-one.html#entities",
  "text": "Entities Role Entity What it is Motion binary_sensor/pir The PIR: quick to see someone arrive. Presence binary_sensor/mmwave The mmWave radar: sees someone sitting still, so occupancy fusion holds the room while they stay. Light level sensor/illuminance In lux. Its own occupancy entity isn’t read, discovered or not: it combines the PIR and radar on the device, with its own off delay, and occupancy fusion does that combining here."
 },
 {
  "title": "Everything Presence One",
  "section": "Inputs",
  "description": "Input messages From Topic Effect The broker <device>/binary_sensor/<entity>/state : ON or OFF Motion and prese",
  "url": "node-everything-presence-one.html#inputs",
  "text": "Input messages From Topic Effect The broker <device>/binary_sensor/<entity>/state : ON or OFF Motion and presence, as below. The broker <device>/sensor/<entity>/state : a number The light level. The broker <device>/status : online or offline Shown on the status; decides whether retained states count. An MQTT in node wired to its input changes nothing."
 },
 {
  "title": "Everything Presence One",
  "section": "Outputs",
  "description": "Two output ports Port Message Connect to 1 · Motion and presence {source: \"motion\" | \"presence\", payload: true",
  "url": "node-everything-presence-one.html#outputs",
  "text": "Two output ports Port Message Connect to 1 · Motion and presence {source: \"motion\" | \"presence\", payload: true | false} , with baseline: true at a start Occupancy fusion’s input. 2 · Light level {source: \"illuminance\", payload: <lux>} The motion lighting policy’s input. These are fixed: output 1 carries only booleans from ON and OFF , output 2 only a number. Anything else, such as nan , is ignored with a trace and never passed on. Only a change is sent."
 },
 {
  "title": "Everything Presence One",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-everything-presence-one.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node, the one the device uses. The node subscribes to the device’s discovery config ( The node subscribes to exactly the entity state topics below and <device>/status . lt;discovery prefixThe node subscribes to exactly the entity state topics below and <device>/status . gt;/+/The node subscribes to exactly the entity state topics below and <device>/status . lt;deviceThe node subscribes to exactly the entity state topics below and <device>/status . gt;/+/config ), to <device>/status , and to the entity state topics, those below and any its discovery names. Device device · string Empty Required. The device’s ESPHome name: the name its discovery is under, and its MQTT topic prefix unless set otherwise. It cannot contain + or # . Discovery prefix discoveryPrefix · string homeassistant Where the device publishes its MQTT discovery: ESPHome’s default, unless set in its configuration. Empty (or, for a node saved before this setting, missing) means homeassistant . It cannot contain + or # ."
 },
 {
  "title": "Everything Presence One",
  "section": "As Node-RED starts",
  "description": "ESPHome keeps every state retained, so the broker hands the node the device’s states as it subscribes. While t",
  "url": "node-everything-presence-one.html#restart",
  "text": "ESPHome keeps every state retained, so the broker hands the node the device’s states as it subscribes. While the device’s status is online , they are its current state, and the node passes motion and presence on with baseline: true (presence first): Someone there: occupancy fusion marks the room occupied and sends nothing, so no light is switched on; lights stay as they are, and motion acts from its next change. Room empty: fusion sends occupied: false , so the motion policy starts its vacancy countdown as if the room had just emptied, and the lights go off when it runs out. Device not online: its retained states are ignored. Motion and presence states that arrive before its status are held until it says online ; the light level is passed on as it comes."
 },
 {
  "title": "Everything Presence One",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-everything-presence-one.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Apollo R PRO-1",
  "description": "Message shapes, output ports and settings for the adapter between an Apollo R PRO-1 and a room's occupancy fusion and motion lighting policy.",
  "url": "node-apollo-r-pro-1.html",
  "text": "Message shapes, output ports and settings for the adapter between an Apollo R PRO-1 and a room's occupancy fusion and motion lighting policy."
 },
 {
  "title": "Apollo R PRO-1",
  "section": "Apollo R PRO-1, as the room takes it",
  "description": "The apollo r pro-1 node (type home-device-apollo-r-pro-1 ; canvas label: its name, its device, or “apollo r pr",
  "url": "node-apollo-r-pro-1.html#summary",
  "text": "The apollo r pro-1 node (type home-device-apollo-r-pro-1 ; canvas label: its name, its device, or “apollo r pro-1”) turns an Apollo R PRO-1’s two radars and light sensor (Apollo Automation’s ESPHome presence sensor) into the messages occupancy fusion and the motion lighting policy take. It subscribes through Node-RED’s MQTT broker node itself: no MQTT in, change or function nodes, and never Home Assistant. Its entities are fixed for this device’s firmware; another ESPHome device gets its own node. The device: Apollo R PRO-1 (Apollo Automation’s documentation). Looking for wiring? Follow Motion and occupancy ."
 },
 {
  "title": "Apollo R PRO-1",
  "section": "How it finds its entities",
  "description": "From the device’s own MQTT discovery first. ESPHome describes each entity, retained, on <discovery prefix>/<co",
  "url": "node-apollo-r-pro-1.html#discovery",
  "text": "From the device’s own MQTT discovery first. ESPHome describes each entity, retained, on <discovery prefix>/<component>/<device>/<entity>/config , with its state topic and device class. The node takes binary sensors of class motion as motion, occupancy or presence as presence, and sensors of class illuminance as the light level, skipping any the device marks as disabled by default ( en: false ; on the Apollo, its LD2412 light reading, which isn’t lux), and subscribes to the state topics they name, so a firmware that renames an entity, or a custom topic prefix, still works. Where discovery and the entity names below differ, discovery wins, and the difference is traced. The model must match: the model in the device’s discovery must be the Apollo R PRO-1. Another model’s discovery is ignored, and the status says so. Without discovery , the node uses the entity names below. To turn it on, set mqtt: discovery: true in the device’s ESPHome configuration (ESPHome’s default; some device configurations turn it off) and flash it again. The status ends with discovered , preset , or preset: discovery is another model when the device’s discovery names a different model."
 },
 {
  "title": "Apollo R PRO-1",
  "section": "What it reads without discovery",
  "description": "It has two radars, an LD2450 and an LD2412, and no PIR. Each role is on when any radar that has reported says ",
  "url": "node-apollo-r-pro-1.html#entities",
  "text": "It has two radars, an LD2450 and an LD2412, and no PIR. Each role is on when any radar that has reported says so, and off when every one that has reported says off. Apollo’s firmware has named the LD2450’s entities both ways: without a prefix ( presence , moving_target ) on earlier releases, and with ld2450_ on current ones. The node reads both, and an entity your firmware never publishes doesn’t count. Entities Role Entities What it is Motion binary_sensor/moving_target or binary_sensor/ld2450_moving_target , and binary_sensor/ld2412_moving_target A moving target, from either radar. Presence binary_sensor/presence or binary_sensor/ld2450_presence , and binary_sensor/ld2412_presence Anyone there, still or moving, from either radar. Light level sensor/ltr390_light The LTR390, in lux."
 },
 {
  "title": "Apollo R PRO-1",
  "section": "Inputs",
  "description": "Input messages From Topic Effect The broker <device>/binary_sensor/<entity>/state : ON or OFF Motion and prese",
  "url": "node-apollo-r-pro-1.html#inputs",
  "text": "Input messages From Topic Effect The broker <device>/binary_sensor/<entity>/state : ON or OFF Motion and presence, as below. The broker <device>/sensor/<entity>/state : a number The light level. The broker <device>/status : online or offline Shown on the status; decides whether retained states count. An MQTT in node wired to its input changes nothing."
 },
 {
  "title": "Apollo R PRO-1",
  "section": "Outputs",
  "description": "Two output ports Port Message Connect to 1 · Motion and presence {source: \"motion\" | \"presence\", payload: true",
  "url": "node-apollo-r-pro-1.html#outputs",
  "text": "Two output ports Port Message Connect to 1 · Motion and presence {source: \"motion\" | \"presence\", payload: true | false} , with baseline: true at a start Occupancy fusion’s input. 2 · Light level {source: \"illuminance\", payload: <lux>} The motion lighting policy’s input. These are fixed: output 1 carries only booleans from ON and OFF , output 2 only a number. Anything else, such as nan , is ignored with a trace and never passed on. Only a change is sent."
 },
 {
  "title": "Apollo R PRO-1",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-apollo-r-pro-1.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Broker broker · mqtt-broker None Required. Node-RED’s MQTT broker node, the one the device uses. The node subscribes to the device’s discovery config ( The node subscribes to exactly the entity state topics below and <device>/status . lt;discovery prefixThe node subscribes to exactly the entity state topics below and <device>/status . gt;/+/The node subscribes to exactly the entity state topics below and <device>/status . lt;deviceThe node subscribes to exactly the entity state topics below and <device>/status . gt;/+/config ), to <device>/status , and to the entity state topics, those below and any its discovery names. Device device · string Empty Required. The device’s ESPHome name: the name its discovery is under, and its MQTT topic prefix unless set otherwise. It cannot contain + or # . Discovery prefix discoveryPrefix · string homeassistant Where the device publishes its MQTT discovery: ESPHome’s default, unless set in its configuration. Empty (or, for a node saved before this setting, missing) means homeassistant . It cannot contain + or # ."
 },
 {
  "title": "Apollo R PRO-1",
  "section": "As Node-RED starts",
  "description": "ESPHome keeps every state retained, so the broker hands the node the device’s states as it subscribes. While t",
  "url": "node-apollo-r-pro-1.html#restart",
  "text": "ESPHome keeps every state retained, so the broker hands the node the device’s states as it subscribes. While the device’s status is online , they are its current state, and the node passes motion and presence on with baseline: true (presence first): Someone there: occupancy fusion marks the room occupied and sends nothing, so no light is switched on; lights stay as they are, and motion acts from its next change. Room empty: fusion sends occupied: false , so the motion policy starts its vacancy countdown as if the room had just emptied, and the lights go off when it runs out. Device not online: its retained states are ignored. Motion and presence states that arrive before its status are held until it says online ; the light level is passed on as it comes."
 },
 {
  "title": "Apollo R PRO-1",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: ",
  "url": "node-apollo-r-pro-1.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). It reads its device’s topics itself, through its Broker: a device topic sent by wire (an MQTT in node left wired in) isn’t acted on, as a device’s messages aren’t all safe to act on twice, and the node says so, on its status and in a warning once per deploy: remove the MQTT in node. A Status node’s message is refused the same way, with Status node not used on its status: the node runs its startup as its Broker connects. Remove the Status node."
 },
 {
  "title": "Sony Bravia",
  "description": "Message shapes, output port and settings for the device node that reads and sets a Sony Bravia TV's power for a display controller.",
  "url": "node-sony-bravia.html",
  "text": "Message shapes, output port and settings for the device node that reads and sets a Sony Bravia TV's power for a display controller."
 },
 {
  "title": "Sony Bravia",
  "section": "A TV’s power, for the display controller",
  "description": "The sony bravia node (type home-device-sony-bravia ; canvas label: its name, or “sony bravia”) answers a displ",
  "url": "node-sony-bravia.html#summary",
  "text": "The sony bravia node (type home-device-sony-bravia ; canvas label: its name, or “sony bravia”) answers a display mode controller ’s TV commands over the TV’s own local REST API: the TV has no MQTT. Wire the controller’s device output into this node and this node’s output back into the controller. It is the TV’s only path: set the TV’s pre-shared key here. It reads and sets power only, and never goes through Home Assistant. On the TV, turn on IP control with pre-shared key authentication, and set the key. The API: Sony’s Bravia REST API reference (its system service)."
 },
 {
  "title": "Sony Bravia",
  "section": "Inputs",
  "description": "Input messages From Message Effect A display controller’s device output msg.display_command = {device: \"tv\", o",
  "url": "node-sony-bravia.html#inputs",
  "text": "Input messages From Message Effect A display controller’s device output msg.display_command = {device: \"tv\", operation: \"query_power\", generation} Reads the TV’s power ( getPowerStatus ) and sends the reading. A display controller’s device output msg.display_command = {device: \"tv\", operation: \"set_power\", power: \"on\" | \"standby\", generation} Sets the TV’s power ( setPowerStatus ) and sends nothing: the controller reads it again to confirm. Anything else Another device’s command, or any other message Ignored, so it can share that output with the screen’s cover node and a power meter node."
 },
 {
  "title": "Sony Bravia",
  "section": "Output",
  "description": "One output port Port Message Connect to 1 · Readings msg.display = {kind: \"observed\", device: \"tv\", power: \"on",
  "url": "node-sony-bravia.html#outputs",
  "text": "One output port Port Message Connect to 1 · Readings msg.display = {kind: \"observed\", device: \"tv\", power: \"on\" | \"standby\", source: \"device\", generation, observedAt} , and msg.payload the power; or, when the TV can’t be reached or refuses, msg.display = {kind: \"transport_failed\", device: \"tv\", operation, generation, reason} The display controller’s input. The reason is short and safe to show, such as timeout , http_403 or rpc_error ; the status shows it too. The TV pushes nothing, so it is read only when the controller asks."
 },
 {
  "title": "Sony Bravia",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-sony-bravia.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Host host · string Empty Required. The TV’s address, as a host name or IP address, optionally with :port . Pre-shared key psk · credential Empty Required. The key set on the TV. It stays in Node-RED’s encrypted credential store, and is never sent in a message or shown on the status. Timeout timeoutMs · number 5000 Milliseconds each request may take, 250 or more. Keep it below the controller’s Query timeout milliseconds ."
 },
 {
  "title": "Sony Bravia",
  "section": "Status",
  "description": "waiting for a command (grey ring): it reads the TV only when asked. on (green dot) or standby (grey dot), from",
  "url": "node-sony-bravia.html#status",
  "text": "waiting for a command (grey ring): it reads the TV only when asked. on (green dot) or standby (grey dot), from the TV’s last answer. unreachable: <reason> (red ring): the last call failed, with a short reason such as timeout ; the next command tries again. invalid configuration (red ring): a setting is missing or unusable, such as no host or pre-shared key; the reason is in the log."
 },
 {
  "title": "Broadlink IR",
  "description": "Message shapes, output port and settings for the device node that sends a projector's IR power code from a Broadlink blaster, for a display controller.",
  "url": "node-broadlink-ir.html",
  "text": "Message shapes, output port and settings for the device node that sends a projector's IR power code from a Broadlink blaster, for a display controller."
 },
 {
  "title": "Broadlink IR",
  "section": "A projector’s power button, straight from the blaster",
  "description": "The broadlink ir node (type home-device-broadlink-ir ; canvas label: its name, or “broadlink ir”) sends a proj",
  "url": "node-broadlink-ir.html#summary",
  "text": "The broadlink ir node (type home-device-broadlink-ir ; canvas label: its name, or “broadlink ir”) sends a projector’s IR power code from a Broadlink RM4 mini IR blaster when a display mode controller switches the projector’s power. It talks to the blaster over the blaster’s own local network protocol: no Home Assistant, and no cloud. Only the RM4 mini, for now. Other Broadlink models frame their messages differently and aren’t supported yet. In the Broadlink app, the blaster must not be locked: a locked blaster refuses local control. The protocol is our own implementation, written from its public description; the RM4 mini’s framing, which that description doesn’t cover, is to be confirmed on a real blaster."
 },
 {
  "title": "Broadlink IR",
  "section": "Wiring",
  "description": "Wire the display controller’s device output into this node. Its output carries each command’s result, and lear",
  "url": "node-broadlink-ir.html#wiring",
  "text": "Wire the display controller’s device output into this node. Its output carries each command’s result, and learnt codes: leave it unwired, or send it to a Debug node."
 },
 {
  "title": "Broadlink IR",
  "section": "The power code",
  "description": "The Power code is base64, in Broadlink’s IR format: one code, or a toggle pair (two, separated by a comma) sen",
  "url": "node-broadlink-ir.html#code",
  "text": "The Power code is base64, in Broadlink’s IR format: one code, or a toggle pair (two, separated by a comma) sent in turn. Get it one of two ways: From Home Assistant , if its Broadlink integration has learnt it: the file .storage/broadlink_remote_<id>_codes holds the codes as JSON, under data , then the device’s name, then the command’s, such as data.projector.power . Copy the base64 (or, for a pair, both, comma-separated). By learning it : send this node msg.broadlink = {learn: true} (an Inject node will do). While the status says learning: press the remote’s button , point the projector’s remote at the blaster and press power. The code comes out as msg.payload , base64; the status says captured , or learning timed out ."
 },
 {
  "title": "Broadlink IR",
  "section": "Inputs",
  "description": "Input messages From Message Effect A display controller’s device output msg.display_command = {device: \"projec",
  "url": "node-broadlink-ir.html#inputs",
  "text": "Input messages From Message Effect A display controller’s device output msg.display_command = {device: \"projector\", operation: \"set_power\", power: \"on\" | \"standby\", generation, …} On: one press of the power code. Standby: a press, and, with Confirm press after set, a second press that long after, for a projector that asks to confirm switching off. The controller judges by the projector’s power reading, and sends this only when the reading differs. Your flow msg.display_command = {device: \"projector\", operation: \"power_toggle\", generation, …} One press, with no confirm press. The display controller doesn’t send this. Your flow msg.display = {kind: \"command\", device: \"projector\", operation: \"set_power\" or \"power_toggle\", …} The same, in the device contract’s form; it wins if both are there. Your flow msg.broadlink = {learn: true} Learns a code (above). Anything else Another device’s command, or any other message Ignored."
 },
 {
  "title": "Broadlink IR",
  "section": "Output",
  "description": "One output port Port Message Connect to 1 · Results and codes After a toggle: msg.display = {kind: \"command_re",
  "url": "node-broadlink-ir.html#outputs",
  "text": "One output port Port Message Connect to 1 · Results and codes After a toggle: msg.display = {kind: \"command_result\", generation, ok, reason} , with msg.payload true or false. After learning: msg.broadlink = {kind: \"observed\", code} with msg.payload the code, or {kind: \"command_result\", operation: \"learn\", ok: false, reason: \"timeout\"} . A Debug node, or nothing. The display controller confirms the projector by its power, not by this result. A reason is short and safe to show, such as timeout (no answer), auth_refused (the blaster refused; is it locked?), device_error or no_power_code . The status shows connecting while it finds and authorises the blaster, then ready ; sent after a code; learning: press the remote’s button , then captured or learning timed out ; and refused: unlock it in the Broadlink app or unreachable: <reason> when it can’t reach it. A failed send authorises again once and retries, as after the blaster restarts."
 },
 {
  "title": "Broadlink IR",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-broadlink-ir.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Host host · string Empty Required. The blaster’s address, as a host name or IP address (port 80 unless given as host:port ). Power code powerCode · string Empty The code, base64 (above). Empty until you set it: a toggle then fails with no_power_code . Model model · string rm4-mini The blaster’s model. Only the RM4 mini, for now. Timeout timeoutMs · number 5000 Milliseconds to wait for each answer, 250 or more. Learning time learnSeconds · number 30 Seconds to listen when learning, 5 or more. Confirm press after confirmMs · number Empty For a projector that asks to confirm switching off: the milliseconds between the first and second press of a standby. Empty: standby is one press."
 },
 {
  "title": "Denon AVR",
  "description": "Message shapes, output port and settings for the device node that speaks a Denon or Marantz receiver's own protocol, for the AVR controller.",
  "url": "node-denon-avr.html",
  "text": "Message shapes, output port and settings for the device node that speaks a Denon or Marantz receiver's own protocol, for the AVR controller."
 },
 {
  "title": "Denon AVR",
  "section": "The receiver’s language, in one place",
  "description": "The denon avr node (type home-device-denon-avr ; canvas label: its name, or “denon avr”) turns an AVR controll",
  "url": "node-denon-avr.html#summary",
  "text": "The denon avr node (type home-device-denon-avr ; canvas label: its name, or “denon avr”) turns an AVR controller ’s neutral commands into a Denon or Marantz receiver’s telnet protocol, and the receiver’s status lines into neutral readings. It owns the receiver’s source codes and its volume scale, and connects to the receiver itself, so there are no TCP nodes. Its protocol is the one this package’s AVR controller has used with a Denon AVR-X2500H; other Denon and Marantz receivers that speak the same IP protocol are likely to work, but aren’t tested. Wire the AVR controller’s output 1 into this node and this node’s output back into the controller. Its Sources holds the receiver’s input codes; the controller’s own are only names. One telnet client at a time. The receiver takes one telnet connection: nothing else should hold its port. The usual other client is Home Assistant’s Denon AVR integration with its Use telnet option on: turn that off (Home Assistant then reads the receiver over HTTP), and remove any TCP node left from before."
 },
 {
  "title": "Denon AVR",
  "section": "Inputs",
  "description": "Input messages From Message Effect The AVR controller’s output 1 msg.avr_command = {operation, …} query : PW? ",
  "url": "node-denon-avr.html#inputs",
  "text": "Input messages From Message Effect The AVR controller’s output 1 msg.avr_command = {operation, …} query : PW? ZM? SI? MV? . power on or standby: PWON or PWSTANDBY . main_zone on: ZMON . source with a name: SI and its code from Sources ; a name with no code is an error naming it. volume with volumeDb : MV on the receiver’s scale (80 is 0 dB). Anything else Any other message Ignored."
 },
 {
  "title": "Denon AVR",
  "section": "Output",
  "description": "One output port Port Message Connect to 1 · Readings One per status line: msg.avr = {kind: \"observed\", power |",
  "url": "node-denon-avr.html#outputs",
  "text": "One output port Port Message Connect to 1 · Readings One per status line: msg.avr = {kind: \"observed\", power | mainZone | source | volumeDb, observedAt} , the source by its name in Sources (null for a code with none), the volume in dB. The AVR controller’s input. It connects once the flows start, and again a few seconds after a drop; the status shows whether it is connected. A command while it isn’t is not sent, and the status says so: the controller asks again, and confirms by what the receiver reports."
 },
 {
  "title": "Denon AVR",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. ",
  "url": "node-denon-avr.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Host host · string Empty Required. The receiver’s address, as a host name or IP address. Port port · number 23 Its telnet port. Sources sources · JSON {\"shield\":\"SAT/CBL\",\"playstation\":\"GAME\"} The AVR controller’s source names mapped to the receiver’s input codes; each code once."
 },
 {
  "title": "Room lighting controller",
  "description": "Message shapes, output and settings for the node that owns one room's lights. It turns intents into light commands, tracks who controls each light, and applies the style it is sent.",
  "url": "node-room-controller.html",
  "text": "Message shapes, output and settings for the node that owns one room's lights. It turns intents into light commands, tracks who controls each light, and applies the style it is sent."
 },
 {
  "title": "Room lighting controller",
  "section": "One room. One owner of its light commands.",
  "description": "The room lighting controller turns intents from policies (motion, wall switches, activities) into light comman",
  "url": "node-room-controller.html#summary",
  "text": "The room lighting controller turns intents from policies (motion, wall switches, activities) into light commands, keeps track of who controls each light, and styles the lights it controls with the style it is sent. In the palette it is room lighting under home lighting ; on the canvas it shows its name, or “<area> lighting controller”. A room without a circadian lighting policy styles nothing: its lights just go on and off. Looking for wiring? Follow Room lighting for a working room, and Motion and occupancy for the motion path into it."
 },
 {
  "title": "Room lighting controller",
  "section": "Inputs",
  "description": "Policies send msg.lighting . Each light’s reports, and other people’s commands on it, arrive from its adapter ",
  "url": "node-room-controller.html#inputs",
  "text": "Policies send msg.lighting . Each light’s reports, and other people’s commands on it, arrive from its adapter (such as a zigbee2mqtt light ) as msg.light readings: see the neutral light contract . A raw MQTT message is ignored. Input messages Message Fields Meaning lighting.kind = \"intent\" state , targets , values , owner , preserveManual , updateOnOnly , updateOffOnly , manual , person state ON, OFF or TOGGLE for targets (default: all), with optional values : brightnessPct 0-100, colorTempKelvin , colour {hue: 0-360, saturation: 0-100} and transitionSeconds . Any other field the light contract doesn’t name, such as an effect , a device’s own color , or Zigbee2MQTT’s own brightness , color_temp or transition , is left out and never reaches the light, and the rest of the intent is acted on. The node warns once per deploy and shows unnamed light fields left out on its status. An effect has no named field yet. colour with colorTempKelvin is refused, both left out, with a warning and a note on the status: a light can’t show both. A colour on a light the room runs is replaced by the next circadian style; to keep it, send it from a scene (which holds its lights) or as a person’s change ( manual: true ). With preserveManual: true , manual lights are skipped. With updateOnOnly: true , only lights already on are changed; with updateOffOnly: true , only lights already off (activity lighting styles the lights that are on this way). lighting.owner string On an intent, holds its targets on or off for this owner: they are overridden until it releases them. A newer owner goes on top. See owners stack . lighting.area string On an intent or release, the room it is for: acted on only when it matches this room’s Area (compared as in topics), so a scene wired to several rooms reaches only its own lights. Without it, as before: any room it reaches. lighting.kind = \"release\" targets , owner Lets go of overridden targets (default: all) for owner , or for every owner without one. A light goes to the owner beneath, or with none left back to what it was before the first. lighting.kind = \"style\" values , transitionSeconds , until How lights should look, usually from a circadian lighting policy. values is {brightnessPct, colorTempKelvin} or null . msg.light readings kind , target , and the reading’s fields From each light’s adapter: its reports, other people’s commands on it, its availability, and its answers to restyles. See the neutral light contract . lighting.kind = \"startup\" None Asks each light for a reading ( observe on output 1, its light commands) and, with publishing on, announces the room’s state and discovery again. lighting.kind = \"observe\" targets An activity’s refresh, as activity lighting sends it: asks each named light of this room for a fresh reading ( {kind: \"observe\", target, refresh: true} on output 1); the readings come back on output 2. A name the room doesn’t have in its Targets JSON isn’t asked, and is said once per deploy, in a warning and a note on the status. msg.status from a Status node Any Not acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. Intent with an owner · msg.lighting { kind: \"intent\", targets: [\"wall\", \"lamp\"], state: \"ON\", source: \"activity\", owner: \"theatre\", values: {brightnessPct: 25, colorTempKelvin: 2500}, preserveManual: true } brightnessPct: 0 is the dimmest the light goes, not off: send state: \"OFF\" to switch it off. A value that isn’t a number, or a colour temperature of 0 or less, is left out with a warning. Circadian, sleep and schedule messages go to the circadian lighting policy ; the room ignores them, with a warning."
 },
 {
  "title": "Room lighting controller",
  "section": "Outputs",
  "description": "Output messages Port Message Connect to 1 · Light commands msg.light = {kind: \"command\", target, state, bright",
  "url": "node-room-controller.html#outputs",
  "text": "Output messages Port Message Connect to 1 · Light commands msg.light = {kind: \"command\", target, state, brightnessPct?, colorTempKelvin?, transitionSeconds?, colour?, restyle?, source, id} , and {kind: \"observe\", target} at its startup message. Every light’s adapter; each acts only on its own target. 2 · Light readings Each light’s observed reading, passed on with control and manual . Activity lighting, if any. Don’t rewrite the lights’ commands. Each light’s adapter watches the light’s command path to tell the room’s commands from other people’s, so a function that rewrites them on the way makes them look like someone else’s. A bare ON or OFF that arrives within 5 seconds of one of the room’s commands with that power, before that command has come back, is taken as that command (the room traces mutated-own-command ), and the room restyles a light after someone else’s bare ON at most once every 5 seconds."
 },
 {
  "title": "Room lighting controller",
  "section": "The neutral light contract",
  "description": "The room speaks to each light through an adapter on msg.light : commands out (port 2), readings in. The zigbee",
  "url": "node-room-controller.html#light-contract",
  "text": "The room speaks to each light through an adapter on msg.light : commands out (port 2), readings in. The zigbee2mqtt light node is one adapter; any flow that answers the same messages works in its place, for a light that isn’t Zigbee2MQTT’s. Values are brightness in percent and colour temperature in kelvin, and every message names the light’s target id. Readings an adapter sends the room Reading Fields When observed on , brightnessPct? , colorTempKelvin? , fields (what it reports at all: brightness , colorTemp ), showsLast (it shows exactly the last command sent to it), observedAt , and id : the command it shows, when it shows the last one Whenever the light reports. external state (ON, OFF, TOGGLE or empty), setsValues , observedAt Someone else’s command on the light. With setsValues , the room takes it as a person’s change. echo-changed id (or null ), state One of the room’s commands seen again, changed on the way: never someone else’s. skipped / sent id (and for skipped , observedAt of its last report) The answer to every restyle command: skip it only when the light already shows it. availability online Whether the light is reachable: shown, never acted on. command_result id , ok , reason? (such as unavailable ) What became of a command, sent or not and why. The room confirms from the light’s reports and ignores it; the backlighting controller, driving a light, uses it. A reading naming a backlighting controller’s command tells the room the light is a backlight, which it says once: a backlight isn’t a room light. An adapter judges equality in its device’s own units; the room never compares values. One that can’t ask its light for a reading ignores observe . The neutral light contract below has every message in full."
 },
 {
  "title": "Room lighting controller",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-room-controller.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label; a new palette node starts unnamed. Area area · string Empty Needed only when publishing state or discovery, and then with a letter or digit. Topics and IDs use it in lowercase, with anything but letters, digits, _ and - as _ . Publish homeAssistant · enum off : Don’t publish Don’t publish ( off ); MQTT state ( state ): each light’s control state and the room’s availability as retained MQTT topics, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and a control sensor for each light announced to Home Assistant, which reads that state. Not set reads as Don’t publish. A room with the older publishState or discovery switched on and no Publish is an invalid configuration: re-save this node , choosing Publish. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which the room publishes itself (see MQTT and Home Assistant ). A room set to publish without one keeps controlling its lights but publishes nothing, warning once per deploy and showing not publishing: choose a Broker ; with Don’t publish it talks no MQTT. Opening and saving the room offers the first broker in your flows. Display name displayName · string Empty The name Home Assistant shows for the room’s device (“<display name> Lighting Controller”) and its control sensors. Empty uses the area. Discovery prefix discoveryPrefix · string homeassistant The topic prefix Home Assistant listens on for discovery. Targets JSON targets · JSON [] A JSON list of lights, each {\"id\"} : the name its adapter’s Target and the policies use. Add \"onOffOnly\": true for a light that only switches on and off: it is never sent brightness, colour or a transition. A target that gives a light’s topics ( stateTopic , commandTopic ) is an invalid configuration: a room reaches its lights through light adapters, so add one for each and give the target its id alone. Turn-on transition seconds initialTransitionSeconds · number 1 The transition for a light switched on, styled or with an intent’s values. New nodes use node-based Home Assistant identifiers ( idScheme = \"node\" ), so renaming the area keeps the entities; a node saved before that setting keeps its area-named entities. That internal marker is set when a node is added from the palette; it is not an editor setting."
 },
 {
  "title": "Room lighting controller",
  "section": "Control state",
  "description": "Each target has one control state. in-control : the room styles the light with the style it is sent. This is t",
  "url": "node-room-controller.html#control-state",
  "text": "Each target has one control state. in-control : the room styles the light with the style it is sent. This is the default. overridden : another owner, such as an activity or a scene, holds the light on or off. Styles and owner-less intents leave it alone until it is released. manual : a person set the light: an intent with manual: true (a wall switch’s double press), or someone else’s command on it with values, as its adapter reports it. An intent’s values alone don’t make a light manual. Switching circadian lighting on returns manual lights to in-control. An overridden light changes only for an intent with an owner (its own, or a newer owner who takes it over), a person ( manual: true , person: true , someone else’s command on the light as its adapter reports it, or a change seen at the light), or a release. Any other intent, including motion ON or OFF, leaves it alone and is traced as ignored held-by . A person switching a held light off returns it to in-control; a person switching on a light an owner holds off makes it manual. Either way it leaves every owner, and their later releases leave it alone. Owners stack The first owner to take a light records what it was: its control state, whether it was on, and the brightness and colour temperature it last reported. A newer owner goes on top and sets the light; the owner beneath keeps its own request, and sending again updates it without changing the light. The owners, and what each light was, are kept with the room’s state, so they survive a redeploy with a context store. Releasing the owner on top hands the light to the owner beneath, with what that owner last asked for. Releasing an owner beneath a newer one just drops it; the light is left as it is. When the last owner lets go (or on a release without owner ), the light goes back to what was recorded. A light the room was running is the room’s again, on or off as it was: on, it takes the room’s style as it is now. A light that was off goes off. A light a person had set gets the values it last reported, and stays manual. A motion OFF intent carries vacantSince , so a light a person set after the room went vacant stays on. Control states are kept in the node’s context. When the node starts with nothing saved (its first deploy, or a redeploy or restart without a context store), it leaves every light as it is until an intent names it, someone switches it on with a bare ON, or circadian lighting is switched on. See the recommended context store ."
 },
 {
  "title": "Room lighting controller",
  "section": "Style",
  "description": "The room keeps the latest style it was sent and uses it when a light it controls comes on with no values given",
  "url": "node-room-controller.html#style",
  "text": "The room keeps the latest style it was sent and uses it when a light it controls comes on with no values given (a motion ON, a wall-switch press), on each new style for lights that are on, after someone else’s bare ON, and when the last owner releases a light the room was running. A style never switches a light on or off and never reaches a light that an owner holds or a person set. With no style, or once a style has run out ( until ), the lights just go on and off. Style · msg.lighting { kind: \"style\", values: {brightnessPct, colorTempKelvin} | null, transitionSeconds, until }"
 },
 {
  "title": "Room lighting controller",
  "section": "Optional MQTT and Home Assistant",
  "description": "New nodes start with Don’t publish . Otherwise, topics are named after the Area : Guest Room publishes under h",
  "url": "node-room-controller.html#publishing",
  "text": "New nodes start with Don’t publish . Otherwise, topics are named after the Area : Guest Room publishes under home/guest_room/… . The room publishes itself, through its Broker (Node-RED’s MQTT broker node), which publishing needs: no MQTT out and no Status node go around it. Each time the broker connects, reconnects included, and each time Home Assistant comes back ( online on <prefix>/status , its birth message), the room clears what it no longer publishes and announces everything again: its entities, its availability and every light’s control state. So entities come back by themselves after a broker or Home Assistant restart. As it stops, it sends offline ; deleted, it clears what it published. Published topics Topic Retained Payload home/<area>/lighting/<target>/control Yes {\"state\": \"in-control\" | \"overridden\" | \"manual\", \"owner\": string | null, \"available\"?: boolean} , at startup and whenever a target’s control state or availability changes. available appears once the light’s adapter has reported it. home/<area>/lighting/availability Yes online once the flows start, offline as it stops. The availability messages get through only when this node is stopped on its own, so set the MQTT broker node’s Birth, Close and Will messages to the same. With discovery on, Home Assistant gets a diagnostic sensor per light showing its control state, with the owner as an attribute. The entities are announced once the flows start, before online , and again at the startup message; switching discovery off removes them at the next startup message. Home Assistant shows state here; the room never commands lights through it. See Home Assistant ."
 },
 {
  "title": "Room lighting controller",
  "section": "Status",
  "description": "The node status reads styled or unstyled , then how many lights are on, how many are manual, how many are over",
  "url": "node-room-controller.html#status",
  "text": "The node status reads styled or unstyled , then how many lights are on, how many are manual, how many are overridden when any are, and how many lights are offline when any are (as their adapters report), for example styled · 2 on · 0 manual · 1 offline . The dot is yellow while any light is manual, green while styled, and grey otherwise."
 },
 {
  "title": "Room lighting controller",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). A Status node’s message isn’t acted on: the node runs its",
  "url": "node-room-controller.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). A Status node’s message isn’t acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node."
 },
 {
  "title": "Circadian lighting policy",
  "description": "Message shapes, outputs and settings for the node that works out how lights should look over the day and sends it to room lighting controllers as a style.",
  "url": "node-circadian-policy.html",
  "text": "Message shapes, outputs and settings for the node that works out how lights should look over the day and sends it to room lighting controllers as a style."
 },
 {
  "title": "Circadian lighting policy",
  "section": "A style for the day, not a light command.",
  "description": "The circadian lighting policy works out a brightness and colour temperature for lights that nobody has set oth",
  "url": "node-circadian-policy.html#summary",
  "text": "The circadian lighting policy works out a brightness and colour temperature for lights that nobody has set otherwise, and sends it to room lighting controllers as a style . In the palette it is circadian policy under home lighting ; on the canvas it shows its name, or “<area> circadian lighting”. The lights rise to the daytime level over the hour after waking, stay there through the day, and wind down to the sleep levels over the three hours before bed. Sleep mode holds the sleep levels whatever the time. Times are the Node-RED host’s local time. One policy can style several rooms, or each area can have its own. Looking for wiring? Follow Room lighting to wire it into a room, and House schedule to share wake and bed times between rooms."
 },
 {
  "title": "Circadian lighting policy",
  "section": "Inputs",
  "description": "Changes arrive as msg.lighting , or as MQTT set topics while it publishes (with a Broker , read from the broke",
  "url": "node-circadian-policy.html#inputs",
  "text": "Changes arrive as msg.lighting , or as MQTT set topics while it publishes (with a Broker , read from the broker itself). Input messages Message Fields Meaning lighting.kind = \"circadian\" or \"sleep\" enabled true or false switches circadian lighting or sleep. Any other value, such as \"on\" , is refused: nothing changes, and the node logs a warning once per deploy and shows it on its status. lighting.kind = \"schedule\" wakeTime , bedTime \"HH:MM\" , either alone. With its own times, a time set this way lasts until a deploy gives the node a different setting for it. While following a house schedule, it is replaced at the house’s next change and at every flow start. lighting.kind = \"startup\" None Sends the style, and with publishing on, its availability, state and discovery. Its style goes out as the flows start, never waiting on MQTT: its Broker’s connects only announce. topic = home/<area>/circadian/set , home/<area>/sleep/set ON or OFF As the circadian and sleep messages above. Read through its Broker, only while it publishes; sent by wire, not acted on (see By wire ). Retained messages and other payloads are ignored. topic = home/<area>/wake-time/set or bed-time/set A time A time from Home Assistant, with its own times only. msg.status from a Status node Any Not acted on: its style goes out as the flows start, and it announces as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. Switching circadian lighting on takes back the lights a person set, even when it is already on, so a flow can send it to bring lights back into step."
 },
 {
  "title": "Circadian lighting policy",
  "section": "Outputs",
  "description": "One output port Port Message Connect to 1 · Style msg.lighting = {kind: \"style\", source: \"circadian\", values: ",
  "url": "node-circadian-policy.html#outputs",
  "text": "One output port Port Message Connect to 1 · Style msg.lighting = {kind: \"style\", source: \"circadian\", values: {brightnessPct, colorTempKelvin} | null, transitionSeconds, until, takeBack?} One or more room lighting controllers . It sends a style once the flows start, every Restyle interval , at its startup message, and at once when circadian lighting is switched, or while it is on, when sleep or the times change. Each style lasts three intervals: if the policy stops (deleted, disabled, or its flow stopped), rooms stop styling soon after. Deleted with a modified deploy, it tells rooms at once. While circadian lighting is off it sends its daytime style (its Daytime brightness and kelvin), at any hour, so the lights a room controls that are on settle at daytime rather than staying at the last circadian level, and lights switched on later get it. Lights a person set or another owner holds, and on/off-only lights, are left as they are, by the room’s own rules. Sleep and time changes then send no style of their own: sleep doesn’t apply while circadian lighting is off. A style is not a request to change a light. It never switches a light on or off, and never reaches a light that an owner (such as an activity) holds or a person set."
 },
 {
  "title": "Circadian lighting policy",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Transition and interval values are in seconds . Editor settings",
  "url": "node-circadian-policy.html#settings",
  "text": "Defaults below are from the editor definition. Transition and interval values are in seconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Schedule houseSchedule · config node None A house schedule, so several rooms share one wake and bed time; none uses its own Wake time and Bed time . Following a house, it has no time entities of its own: the house schedule MQTT node offers them. Wake time wakeTime · HH:MM 07:00 Its own wake time, without a schedule. Bed time bedTime · HH:MM 23:00 Its own bed time, without a schedule. Daytime brightness % maxBrightnessPct · number 100 Brightness at full day. Daytime kelvin maxColorTempKelvin · number 6500 Colour temperature at full day. Sleep brightness % sleepBrightnessPct · number 1 Brightness in sleep. Sleep kelvin sleepColorTempKelvin · number 2200 Colour temperature in sleep. Restyle transition (s) refreshTransitionSeconds · number 60 How long a room takes to move a light that is on to a new style. A light turning on uses the room’s own transition. Restyle interval (s) refreshSeconds · number 60 How often it sends its style, at least 10 seconds. Start in sleep mode initialSleep · boolean false Starts with sleep on. Area area · string Empty Needed when publishing, and then with a letter or digit; topics are made from it. Publish homeAssistant · enum off : Don’t publish Don’t publish ( off ); MQTT state ( state ): its circadian and sleep switches’ state, its wake and bed times and its availability, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and its switches and time entities announced to Home Assistant, which read that state. Not set reads as Don’t publish. A node with the older publishState or discovery switched on and no Publish is an invalid configuration: re-save this node , choosing Publish. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes and reads its set topics itself: it announces everything each time the broker connects, reconnects included (its style, and a house schedule’s times, go out as the flows start, never waiting on MQTT), and announces everything again each time Home Assistant comes back. Needed to publish: set to publish without one, it keeps running its job but publishes nothing and reads no set topics, warning once per deploy and showing not publishing: choose a Broker ; with Don’t publish it talks no MQTT. Opening and saving the node offers the first broker in your flows. Discovery prefix discoveryPrefix · string homeassistant The topic prefix Home Assistant listens on for discovery. New nodes name their Home Assistant entities after the node ( idScheme = \"node\" ). That internal marker is not an editor setting."
 },
 {
  "title": "Circadian lighting policy",
  "section": "Optional MQTT and Home Assistant",
  "description": "Publishing is off unless switched on. Its topics are named after the area, such as home/<area>/circadian/set .",
  "url": "node-circadian-policy.html#publishing",
  "text": "Publishing is off unless switched on. Its topics are named after the area, such as home/<area>/circadian/set . It publishes and reads its set topics through its Broker , which publishing needs. Published topics and incoming requests Topic Direction Payload home/<area>/circadian/availability Published · retained Availability. home/<area>/circadian/state , …/set Published / read ON or OFF . home/<area>/sleep/state , …/set Published / read ON or OFF . home/<area>/wake-time/state , …/set Published / read HH:MM:SS , with its own times only. home/<area>/bed-time/state , …/set Published / read HH:MM:SS , with its own times only. With Publish set to MQTT state and Home Assistant discovery , Home Assistant shows Circadian lighting and Sleep switches and, with its own times, Wake time and Bed time, on the policy’s own device. See Home Assistant ."
 },
 {
  "title": "Circadian lighting policy",
  "section": "Status",
  "description": "While styling, a green dot shows day or sleep with the current brightness and kelvin, for example day · 100% 6",
  "url": "node-circadian-policy.html#status",
  "text": "While styling, a green dot shows day or sleep with the current brightness and kelvin, for example day · 100% 6500K . With circadian lighting off, a grey dot shows off . When its chosen house schedule is missing, the status adds schedule missing: own times . A refused enable value shows a yellow ring, refused <source> <value>: send true or false , and nothing changes."
 },
 {
  "title": "Circadian lighting policy",
  "section": "By wire",
  "description": "Send it msg.lighting = {kind: \"circadian\"} or {kind: \"sleep\"} with enabled , or {kind: \"schedule\", wakeTime, b",
  "url": "node-circadian-policy.html#by-wire",
  "text": "Send it msg.lighting = {kind: \"circadian\"} or {kind: \"sleep\"} with enabled , or {kind: \"schedule\", wakeTime, bedTime} : a flow’s input is the package’s own messages, and its MQTT topics are its Broker’s. A set topic sent by wire (as from an MQTT in node) isn’t acted on: the node warns once per deploy, naming the message to send, and shows topic by wire not used on its status. Its Broker reads the topic itself; remove the MQTT in node. A Status node’s message isn’t acted on either, as the node starts as the flows start and announces as its Broker connects: it warns once per deploy and shows Status node not used . Remove the Status node."
 },
 {
  "title": "Motion lighting policy",
  "description": "Message shapes, outputs and settings for the node that turns occupancy and light level into lighting intents for a room.",
  "url": "node-motion-policy.html",
  "text": "Message shapes, outputs and settings for the node that turns occupancy and light level into lighting intents for a room."
 },
 {
  "title": "Motion lighting policy",
  "section": "Lights on when occupied and dark. Off once vacant.",
  "description": "The motion lighting policy turns normalised occupancy, illuminance and enable-state events into msg.lighting i",
  "url": "node-motion-policy.html#summary",
  "text": "The motion lighting policy turns normalised occupancy, illuminance and enable-state events into msg.lighting intents: ON when the room is occupied and the light level is at or below the lux cutoff (or no level has been reported yet), and OFF once it has been vacant for the vacancy time. In the palette it is motion policy under home lighting ; on the canvas it shows its name, or “<area> motion policy”. Wall switches go to the switch lighting policy, not here; switch messages sent to this node are ignored. Looking for wiring? Follow Motion and occupancy for the sensor path, and Room lighting for the room it feeds."
 },
 {
  "title": "Motion lighting policy",
  "section": "Inputs",
  "description": "Each message names its kind in msg.source . Input messages msg.source Value Meaning occupancy msg.payload.occu",
  "url": "node-motion-policy.html#inputs",
  "text": "Each message names its kind in msg.source . Input messages msg.source Value Meaning occupancy msg.payload.occupied From the occupancy fusion node. illuminance lux The light level. Lights switch on at or below the cutoff, and also before any level has been reported. A light’s reading msg.light = {kind: \"observed\", on, …} , from the light’s node or the room controller’s readings output (its second) Read for each of its Off targets (by the reading’s target ): once every one of them reads off (someone switched them off), a pending vacancy timer is cancelled. While any is on, or hasn’t been read, the timer stays, so motion still switches the rest off. Another light’s reading, such as a lamp in the room’s other readings, is ignored. area-enabled true / false Enables this node’s motion lighting. Any other value, such as \"ON\" , is refused: nothing changes, and the node logs a warning once per deploy and shows it on its status. delay seconds A new vacancy time, in the same unit as Vacancy seconds . illuminance-cut-off lux A new lux cutoff. pause true / false , with msg.owner true pauses motion lighting and false releases it, for the owner in msg.owner (for example a cover’s name), which is required. A pause lasts at most the Maximum pause unless sent again. startup None Announces its publications again. msg.status from a Status node Any Not acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. Any other Any Not acted on, such as global-enabled or a device’s own report on light : the node warns once per deploy ( msg.source \"…\" isn’t one a motion lighting policy takes ) and shows unsupported input not used on its status. Motion lighting acts only while no owner holds a pause, and a pause cancels a pending vacancy timer, as switching it off does. A vacancy while paused or switched off isn’t forgotten: when motion resumes (every pause released or run out, and switched on) in a room still vacant, the vacancy timer starts then, and the off intent’s vacantSince is when the room went vacant. A pause never changes the enable, which is the user’s own: wire a cover’s moving output here to pause motion while it moves. A delay or illuminance-cut-off message overrides the setting, and lasts across restarts until a deploy gives the node a different Vacancy seconds or Lux cutoff , which then applies. Lasting across a redeploy or restart needs a context store ."
 },
 {
  "title": "Motion lighting policy",
  "section": "Outputs",
  "description": "One output port Port Message Connect to 1 · Lighting intents msg.lighting = {kind: \"intent\", targets, state, s",
  "url": "node-motion-policy.html#outputs",
  "text": "One output port Port Message Connect to 1 · Lighting intents msg.lighting = {kind: \"intent\", targets, state, source} : ON for ON targets , OFF for OFF targets . The OFF intent carries vacantSince . The room lighting controller . Because the OFF intent carries vacantSince , the room lighting controller keeps any light a person set after the room went vacant."
 },
 {
  "title": "Motion lighting policy",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-motion-policy.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label; a new palette node starts unnamed. Area area · string Empty Needed when publishing, and then with a letter or digit; topics and IDs are made from it. ON targets onTargets · JSON [\"main\"] A JSON array of the room’s target names to switch on. OFF targets offTargets · JSON [\"main\"] A JSON array of the room’s target names to switch off once vacant. Vacancy seconds defaultDelaySeconds · number 120 How long the room must be vacant before the OFF intent. Lux cutoff defaultIlluminanceCutoff · number 10 Occupancy switches the lights on when the light level is at or below this, or before any level is reported. Maximum pause (s) maxPauseSeconds · number 600 How long a pause lasts unless renewed, at least 1, so a lost release can’t stop motion lighting for good. Publish homeAssistant · enum off : Don’t publish Don’t publish ( off ); MQTT state ( state ): its enable, delay and availability, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and a motion lighting switch and a vacancy delay number announced to Home Assistant, which read that state. Not set reads as Don’t publish. A node with the older publishState or discovery switched on and no Publish is an invalid configuration: re-save this node , choosing Publish. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes and reads its set topics itself: it runs its startup each time the broker connects, reconnects included (its announcement, and whatever else its startup does), and announces everything again each time Home Assistant comes back. Needed to publish: set to publish without one, it keeps running its job but publishes nothing and reads no set topics, warning once per deploy and showing not publishing: choose a Broker ; with Don’t publish it talks no MQTT. Opening and saving the node offers the first broker in your flows. Discovery prefix discoveryPrefix · string homeassistant The topic prefix Home Assistant listens on for discovery. New nodes name their Home Assistant entities after the node ( idScheme = \"node\" ); motion has no older entities, so not set also means node. That internal marker is set when a node is added from the palette; it is not an editor setting."
 },
 {
  "title": "Motion lighting policy",
  "section": "Optional MQTT and Home Assistant",
  "description": "Off until Publish is set, and then named after the Area . It publishes these and reads its set topics itself, ",
  "url": "node-motion-policy.html#publishing",
  "text": "Off until Publish is set, and then named after the Area . It publishes these and reads its set topics itself, through its Broker , which publishing needs. Published state and incoming requests Topic Direction Payload home/<area>/motion/enabled/state Published · retained ON or OFF : this node’s enable. home/<area>/motion/delay/state Published · retained The vacancy delay in seconds. home/<area>/motion/availability Published · retained online or offline . home/<area>/motion/enabled/set Read by the node ON or OFF , as area-enabled . Retained messages are ignored. home/<area>/motion/delay/set Read by the node A delay of 0 to 86400 seconds, as delay . The switch shows this node’s enable. The node announces itself once the flows have started, and again on msg.source = \"startup\" . See Home Assistant ."
 },
 {
  "title": "Motion lighting policy",
  "section": "Status",
  "description": "The status reads enabled while motion lighting can act; otherwise paused while any owner holds a pause, even i",
  "url": "node-motion-policy.html#status",
  "text": "The status reads enabled while motion lighting can act; otherwise paused while any owner holds a pause, even if it is also switched off, and disabled when it is only switched off. Then come the last light level ( lux ? before one is reported) and the vacancy delay, for example enabled · 4 lux · 120s . An input it doesn’t take adds a note after it, · unsupported input not used . The dot is green while enabled and grey otherwise. A refused enable value shows a yellow ring, refused <source> <value>: send true or false ."
 },
 {
  "title": "Motion lighting policy",
  "section": "After a restart",
  "description": "When the node starts with nothing saved (its first deploy, or a redeploy or restart without a context store), ",
  "url": "node-motion-policy.html#restart",
  "text": "When the node starts with nothing saved (its first deploy, or a redeploy or restart without a context store), it doesn’t know whether the room is occupied, so it counts the room as vacant from then: unless occupancy is reported within Vacancy seconds , it sends its OFF intent. Someone sitting still in a lit room has the lights switched off after the delay unless motion is seen. With a context store, a running off-timer carries on instead."
 },
 {
  "title": "Motion lighting policy",
  "section": "By wire",
  "description": "Send it msg.source = \"area-enabled\" with true or false , or \"delay\" with seconds: a flow’s input is the packag",
  "url": "node-motion-policy.html#by-wire",
  "text": "Send it msg.source = \"area-enabled\" with true or false , or \"delay\" with seconds: a flow’s input is the package’s own messages, and its MQTT topics are its Broker’s. A set topic sent by wire (as from an MQTT in node) isn’t acted on: the node warns once per deploy, naming the message to send, and shows topic by wire not used on its status. Its Broker reads the topic itself; remove the MQTT in node. A Status node’s message isn’t acted on either, as the node runs its startup as its Broker connects: it warns once per deploy and shows Status node not used . Remove the Status node."
 },
 {
  "title": "Occupancy fusion",
  "description": "Message shapes, output ports and settings for the node that turns PIR motion, and optionally presence, into one occupancy signal. Motion establishes occupancy; presence can only hold it.",
  "url": "node-occupancy-fusion.html",
  "text": "Message shapes, output ports and settings for the node that turns PIR motion, and optionally presence, into one occupancy signal. Motion establishes occupancy; presence can only hold it."
 },
 {
  "title": "Occupancy fusion",
  "section": "Motion establishes. Presence holds.",
  "description": "Combines normalised motion and optional presence events into one occupancy event, msg.source = \"occupancy\" , f",
  "url": "node-occupancy-fusion.html#summary",
  "text": "Combines normalised motion and optional presence events into one occupancy event, msg.source = \"occupancy\" , for the motion lighting policy. In the palette it is occupancy under home lighting ; on the canvas it shows its name, or “<area> occupancy”, or “occupancy”. A PIR sensor establishes occupancy. A presence sensor (such as mmWave) can keep an established occupancy going while motion is clear, but it cannot establish occupancy by itself. Looking for wiring? Follow Light a room from motion for the sensor connections and the motion lighting policy after it."
 },
 {
  "title": "Occupancy fusion",
  "section": "Inputs",
  "description": "Each message names its sensor in msg.source . Other sources are ignored. Input messages msg.source msg.payload",
  "url": "node-occupancy-fusion.html#inputs",
  "text": "Each message names its sensor in msg.source . Other sources are ignored. Input messages msg.source msg.payload Effect \"motion\" A boolean or a string Motion on makes the area occupied. Motion off makes it vacant unless a held presence keeps it. Any other payload, such as a device’s own report as an object like {occupancy: true} , isn’t acted on: the node warns once per deploy that a motion or presence payload must be true or false, and shows payload not used: send true or false on its status. Send true or false , as the sensor nodes do ( zigbee2mqtt sensor , Everything Presence One, Apollo R PRO-1), or use a change node to set the payload to the boolean. \"presence\" A boolean or a string (an object isn’t acted on, as above) Only with Presence sensor set to hold. Presence on holds occupancy that motion established; presence off with motion off makes the area vacant. \"startup\" Any Announce the MQTT publications again, as after the broker reconnects. msg.status from a Status node Any Not acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. Strings read as on: on , true , occupied , active , detected . Strings read as off: off , false , clear , inactive , not_detected . Case does not matter; anything else is ignored. A baseline. A motion or presence message with msg.baseline = true is the sensor’s state as Node-RED starts, such as an ESPHome sensor’s retained state while the device is online ( Everything Presence One , Apollo R PRO-1 ): the room as it is, not a new detection. On (motion or presence) makes the area occupied and sends nothing, so no light is switched on; motion acts from its next change. Off is read as usual, so an empty room sends occupied: false and the motion policy starts its vacancy countdown. Motion from a sensor · msg { source: \"motion\", payload: true }"
 },
 {
  "title": "Occupancy fusion",
  "section": "Outputs",
  "description": "One output port Port Message Connect to 1 · Occupancy events msg.source = \"occupancy\" , msg.payload = {kind: \"",
  "url": "node-occupancy-fusion.html#outputs",
  "text": "One output port Port Message Connect to 1 · Occupancy events msg.source = \"occupancy\" , msg.payload = {kind: \"occupancy\", occupied, trigger, reason, sources} . Sent on motion and presence edges, as below. The motion lighting policy’s input. occupied: true on every motion edge from off (or unknown) to on, even when a held presence already kept the area occupied. occupied: false when motion goes off with no presence holding, or presence goes off with motion off, if that sensor was on or not yet known, or the area was occupied. So the first off report from a sensor not yet known (such as after its context is lost) is sent even when the area is already vacant. Presence on never sends an event: it only holds occupancy that motion established. trigger is \"motion\" when motion made the area occupied, otherwise null . reason is motion-active or all-sources-inactive . sources gives the last known motion and presence , each true , false or null when unknown or not used."
 },
 {
  "title": "Occupancy fusion",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-occupancy-fusion.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label; a new palette node starts unnamed. Area area · string Empty Required when publishing, and then with a letter or digit. Topics use it in lowercase, with spaces and other characters as _ . Presence sensor presenceMode · enum none none : PIR only, presence messages are ignored. hold : PIR plus a presence sensor that holds occupancy. Publish homeAssistant · enum off : Don’t publish Don’t publish ( off ); MQTT state ( state ): its occupancy and availability, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and an occupancy binary sensor announced to Home Assistant, which read that state. Not set reads as Don’t publish. A node with the older publishState or discovery switched on and no Publish is an invalid configuration: re-save this node , choosing Publish. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes itself: it runs its startup each time the broker connects, reconnects included (its announcement, and whatever else its startup does), and announces everything again each time Home Assistant comes back. Needed to publish: set to publish without one, it keeps running its job but publishes nothing and reads no set topics, warning once per deploy and showing not publishing: choose a Broker ; with Don’t publish it talks no MQTT. Opening and saving the node offers the first broker in your flows. Discovery prefix discoveryPrefix · string homeassistant Home Assistant discovery topic prefix. Must not be empty or contain + or # . New nodes use node-based Home Assistant identifiers ( idScheme = \"node\" ). That internal marker is set when a node is added from the palette; it is not an editor setting. Occupancy has no older entities, so an unset idScheme also means node-based."
 },
 {
  "title": "Occupancy fusion",
  "section": "Optional MQTT and Home Assistant",
  "description": "Publishing and discovery are off by default. When publishing is on, set Area and choose its Broker , through w",
  "url": "node-occupancy-fusion.html#publishing",
  "text": "Publishing and discovery are off by default. When publishing is on, set Area and choose its Broker , through which it publishes. Published topics Topic Direction Payload home/<area>/occupancy/state Published · retained ON or OFF , with every occupancy event on output 1. home/<area>/occupancy/availability Published · retained online or offline . With discovery on, Home Assistant gets an occupancy binary sensor reading that state. The node announces itself each time its Broker connects, and again when it receives msg.source = \"startup\" . It is a view only: occupancy never goes to devices through Home Assistant. See Use Home Assistant as the panel ."
 },
 {
  "title": "Occupancy fusion",
  "section": "Status",
  "description": "The node status shows occupied (green) or vacant (grey), followed by pir on or pir off once motion is known, a",
  "url": "node-occupancy-fusion.html#status",
  "text": "The node status shows occupied (green) or vacant (grey), followed by pir on or pir off once motion is known, and presence on or presence off once presence is known and in use."
 },
 {
  "title": "Occupancy fusion",
  "section": "By wire",
  "description": "A flow sends it this package’s own messages (above). A Status node’s message isn’t acted on: the node runs its",
  "url": "node-occupancy-fusion.html#by-wire",
  "text": "A flow sends it this package’s own messages (above). A Status node’s message isn’t acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node."
 },
 {
  "title": "Switch lighting policy",
  "description": "Message shapes, output and settings for the node that turns wall switch edges or button actions into lighting intents. It tracks whether the switch input is fresh, stale or unavailable.",
  "url": "node-switch-policy.html",
  "text": "Message shapes, output and settings for the node that turns wall switch edges or button actions into lighting intents. It tracks whether the switch input is fresh, stale or unavailable."
 },
 {
  "title": "Switch lighting policy",
  "section": "A press becomes an intent.",
  "description": "Turns raw switch edges, or single and double actions already classified by the device, into msg.lighting inten",
  "url": "node-switch-policy.html#summary",
  "text": "Turns raw switch edges, or single and double actions already classified by the device, into msg.lighting intents for the room lighting controller. It keeps no occupancy or motion state. In the palette it is switch policy under home lighting ; on the canvas it shows its name, or “<area> switch policy”, or “switch policy”. A single press toggles the targets. A double press switches them on at full brightness as a person’s manual setting. Looking for wiring? Follow Wire wall switches for the switch connections and the room controller after it."
 },
 {
  "title": "Switch lighting policy",
  "section": "Inputs",
  "description": "Each message names its kind in msg.source . Other sources are ignored. Input messages msg.source Other propert",
  "url": "node-switch-policy.html#inputs",
  "text": "Each message names its kind in msg.source . Other sources are ignored. Input messages msg.source Other properties Effect \"switch\" msg.payload = {state: true | false} ; optional msg.retain , msg.baseline , msg.observedAt or msg.payload.observedAt A raw wall switch state. A change is an edge; a second edge within Raw-edge window ms is a double press, otherwise the first edge becomes a single press when the window ends. \"switch-action\" msg.payload = \"single\" or \"double\" , or {action: …} A press the device already classified. Retained messages are ignored. Other actions, such as long , do nothing, and are said once per deploy, in a warning and a note on the status ( long press not used by the switch policy ): wire the same button to your own flow if you want them to do something. A device’s own report as the payload (an object with its action beside other fields, such as a Zigbee2MQTT state with battery and link quality) isn’t acted on: the node warns once per deploy and shows device report not used: send {action} on its status. Use a zigbee2mqtt button node, which sends {action} alone, or a change node that keeps only the action. \"switch-availability\" msg.payload = online , available , on or true ; offline , unavailable , off or false Offline forgets the baseline; the first observation after it re-baselines without a press. A retained observation, or one marked msg.baseline = true (for a polled snapshot), only sets the baseline and never becomes a press. A repeated, unchanged state refreshes freshness without a press. With no baseline yet, the first non-retained report counts as a change and becomes a press: it sends a TOGGLE . Mark the first read of a switch with msg.baseline = true to avoid that. After an offline availability message, the first report re-baselines without a press. The baseline is kept in the node’s context, so it survives a restart only with a context store configured (see Set up a file context store ). A kept baseline counts as unconfirmed until this runtime receives an observation."
 },
 {
  "title": "Switch lighting policy",
  "section": "Outputs",
  "description": "One output: lighting intents, for the room lighting controller’s input. Single press · msg.lighting { kind: \"i",
  "url": "node-switch-policy.html#outputs",
  "text": "One output: lighting intents, for the room lighting controller’s input. Single press · msg.lighting { kind: \"intent\", targets: [\"main\"], state: \"TOGGLE\", source: \"wall\", person: true } A double press sends state: \"ON\" with manual: true and values: {brightnessPct: 100} . Every intent carries person: true ."
 },
 {
  "title": "Switch lighting policy",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Note the units: the window is in milliseconds , freshness in se",
  "url": "node-switch-policy.html#settings",
  "text": "Defaults below are from the editor definition. Note the units: the window is in milliseconds , freshness in seconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Area area · string Empty Optional; labels the node and its traces. Targets targets · JSON array [\"main\"] The room controller targets the intents name. A non-empty JSON array of strings. Raw-edge window ms switchWindowMs · number 500 How long after one edge a second edge counts as a double press. Zero or more. Input freshness seconds switchFreshnessSeconds · number 3600 How long after the last observation the switch input counts as fresh. Greater than zero."
 },
 {
  "title": "Switch lighting policy",
  "section": "Status",
  "description": "Node status Status Meaning switch fresh · <age> (green) Observed in this runtime within the freshness time. sw",
  "url": "node-switch-policy.html#status",
  "text": "Node status Status Meaning switch fresh · <age> (green) Observed in this runtime within the freshness time. switch stale · <age> (yellow) The baseline is known but older than the freshness time, unconfirmed since start, or without a timestamp. switch unavailable (red) The last availability message said offline. awaiting switch baseline (yellow) No switch state is known yet. The age shows in seconds, minutes or hours, and is refreshed on a timer as the input ages."
 },
 {
  "title": "Scene",
  "description": "Message shapes, output ports and settings for a scene: lights held on or off and motion paused while it is on, all handed back when it ends.",
  "url": "node-scene.html",
  "text": "Message shapes, output ports and settings for a scene: lights held on or off and motion paused while it is on, all handed back when it ends."
 },
 {
  "title": "Scene",
  "section": "Take the room for a while, then hand it back",
  "description": "The scene node (type home-lighting-scene ; canvas label: its name, or “scene”) is one scene, such as Bath or E",
  "url": "node-scene.html#summary",
  "text": "The scene node (type home-lighting-scene ; canvas label: its name, or “scene”) is one scene, such as Bath or Exercise mode . While it is on, it holds some of a room’s lights on or off with the values it gives them, and pauses motion lighting. When it ends, by request, by its safety timer, when a device’s power stays below its End below , or by a message your flow sends when its own condition is met, it lets them go, and each room gives its lights back what they were. It reaches lights only through room lighting controllers , so it works with any light adapter and never commands a device through Home Assistant. Looking for a walkthrough? Follow Scenes ."
 },
 {
  "title": "Scene",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect Start msg.scene = {kind: \"start\"} Turns it on. On again: a fresh safety ti",
  "url": "node-scene.html#inputs",
  "text": "Input messages Message Shape Effect Start msg.scene = {kind: \"start\"} Turns it on. On again: a fresh safety timer and a renewed pause; its lights are left as they are, so a person’s change during the scene stands. End msg.scene = {kind: \"end\", by?} Ends it. by , optional, is shown as what ended it, such as \"door opened\" ; without it, request . Ignored, with a trace, when it is off. Power msg.power = {kind: \"observed\", watts} From a power meter node, a zigbee2mqtt power or shelly power node: with End below set, its end trigger (above). End trigger The end above, sent by your flow The condition is your flow’s: a light switched off, a door opened. See End it when something happens . Home Assistant ON or OFF on home/<area>/scene/<name>/set A start, or an end by home-assistant . Read only while it publishes; retained messages are ignored. Startup msg.scene = {kind: \"startup\"} Announces its switch again, and renews its pause while on. msg.status from a Status node Any Not acted on: a scene still on renews its pause as the flows start, and it announces as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. Anything else isn’t acted on, and is said: a warning once per deploy and input not understood on its status. On its Home Assistant set topic, anything but ON or OFF is said the same way ( set not ON or OFF )."
 },
 {
  "title": "Scene",
  "section": "Outputs",
  "description": "Two output ports Port Message Connect to 1 · To rooms As it starts, one owner intent per light: {lighting: {ki",
  "url": "node-scene.html#outputs",
  "text": "Two output ports Port Message Connect to 1 · To rooms As it starts, one owner intent per light: {lighting: {kind: \"intent\", area, targets: [id], state, values?, owner: \"scene:<name>\", source: \"scene\"}} . As it ends, one release per room: {lighting: {kind: \"release\", area, owner, targets, source: \"scene\"}} . Each room lighting controller whose lights it sets. 2 · To motion {source: \"pause\", payload: true, owner} as it starts and every minute while on; payload: false as it ends. Each motion lighting policy to pause while it is on."
 },
 {
  "title": "Scene",
  "section": "Settings",
  "description": "Editor settings and exact defaults Setting / property Default Meaning Name / name None: required Names the sce",
  "url": "node-scene.html#settings",
  "text": "Editor settings and exact defaults Setting / property Default Meaning Name / name None: required Names the scene to its rooms and motion policies (owner scene:<name> ), in its topics and in Home Assistant. Each scene needs its own: the editor marks a name another scene has, compared as in topics ( Bath and bath are the same). Lights / lights [] A JSON array, one entry per light: area (its room controller’s Area), target (the light’s id in that room’s Targets JSON), state ON or OFF , and for an ON light brightnessPct (0-100) and colorTempKelvin (above 0), both optional. A socket is a room target marked on/off only: give it just its state. Empty: the scene only pauses motion. Safety timer / safetyHours 4 Hours until it ends itself, so a forgotten scene doesn’t hold the room. 0 turns it off. End below / endBelowWatts Empty Optional: watts. Once the device has been used since the scene started (a power reading, msg.power , at or above it), a reading below it, held for endBelowSeconds , ends the scene by power ; one at or above it starts the wait again. Before the device is used, low readings (its standby draw) are ignored. Empty, or a scene saved before it: no power end. for (s) / endBelowSeconds 60 How long the power must stay below End below. Area / area Empty Required only while it publishes: it names its topics, home/<area>/scene/<name>/… . Publish / homeAssistant Don’t publish Don’t publish ( off ); MQTT state ( state ): its state, availability and set topic, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and a switch entity for the scene announced to Home Assistant, which read that state. Not set reads as Don’t publish. A node with the older publishState or discovery switched on and no Publish is an invalid configuration: re-save this node , choosing Publish. Broker / broker None Node-RED’s MQTT broker node, through which it publishes and reads its set topic itself: it announces everything each time the broker connects, reconnects included (a scene still on renews its pause and timer as the flows start, never waiting on MQTT), and announces everything again each time Home Assistant comes back. Needed to publish: set to publish without one, it keeps running its job but publishes nothing and reads no set topics, warning once per deploy and showing not publishing: choose a Broker ; with Don’t publish it talks no MQTT. Opening and saving the node offers the first broker in your flows. Discovery prefix / discoveryPrefix homeassistant Home Assistant’s discovery prefix. Scenes use node-based Home Assistant identifiers ( idScheme = \"node\" ), so renaming its area keeps its entity. That is not an editor setting. Lights · a main light off, a TV socket on, a lamp dimmed warm [{\"area\": \"gym\", \"target\": \"main\", \"state\": \"OFF\"}, {\"area\": \"gym\", \"target\": \"tv\", \"state\": \"ON\"}, {\"area\": \"gym\", \"target\": \"lamp\", \"state\": \"ON\", \"brightnessPct\": 30, \"colorTempKelvin\": 2700}]"
 },
 {
  "title": "Scene",
  "section": "What it holds, and what it hands back",
  "description": "Which rooms: each light names its room by the room controller’s Area , and its intents and releases carry it; ",
  "url": "node-scene.html#rules",
  "text": "Which rooms: each light names its room by the room controller’s Area , and its intents and releases carry it; a room acts only on those for its own Area, so two rooms may each have a main . Set the Area on each room a scene uses. Through the room: each light is held under the scene’s owner, so motion, wall switches without a person’s mark, and the circadian style leave it alone while the scene is on, on or off. See owners stack . Handed back: when it ends, each room gives a light back what it was before the scene: on or off as it was, in the room’s style as it is now, or a person’s own values if they had set it. Scenes stack: a newer scene holding a light another holds takes it, and hands it back to the older one when it ends. Ending the older one first leaves the light with the newer. A person’s change stands: a person changing a light the scene holds makes it theirs; the scene’s end leaves it alone. Motion: paused under the scene’s owner, renewed every minute, so it lapses within the motion policy’s maximum pause (10 minutes by default) if the scene node goes away. Keep that Maximum pause above a minute, or motion runs between renewals. Ending the scene lifts its pause; another owner’s pause stands. If the room went vacant during the scene, motion’s vacancy delay starts when the pause lifts. Restarts: its state is kept in its node context. With a context store, a scene on when the flows stopped is still on when they start, with its timer; if its time ran out meanwhile, it ends as they start. Its lights aren’t asked again: the rooms still hold them. Deleted while on: it lets its lights and motion go, when you deploy with “Modified nodes” or “Modified flows”, while the rooms and motion policies are still running. On a full deploy the rooms are stopping too, so its release is lost and its lights stay held: end the scene before you delete it, or change those lights by hand, which makes them a person’s. Its motion pause runs out by itself."
 },
 {
  "title": "Scene",
  "section": "Home Assistant",
  "description": "With an area and Publish set to MQTT state and Home Assistant discovery , Home Assistant gets a switch named a",
  "url": "node-scene.html#publishing",
  "text": "With an area and Publish set to MQTT state and Home Assistant discovery , Home Assistant gets a switch named after the scene. It shows whether the scene is on, and switching it sends ON or OFF to home/<area>/scene/<name>/set , which the scene reads itself, through its Broker . Its availability is home/<area>/scene/<name>/availability ; set the MQTT broker node’s Birth, Close and Will messages as for the other publishing nodes (see Home Assistant ). <name> in topics is the scene’s name in lower case with other characters as _ : exercise_mode ."
 },
 {
  "title": "Scene",
  "section": "Status",
  "description": "on · 3h 59m left (green dot) while on, or on with the timer off. off · ended by timer (grey dot), or by power ",
  "url": "node-scene.html#status",
  "text": "on · 3h 59m left (green dot) while on, or on with the timer off. off · ended by timer (grey dot), or by power , request , home-assistant , deleted or what the end gave. off (grey ring) before it has run."
 },
 {
  "title": "Scene",
  "section": "By wire",
  "description": "Send it msg.scene = {kind: \"start\"} or {kind: \"end\"} : a flow’s input is the package’s own messages, and its M",
  "url": "node-scene.html#by-wire",
  "text": "Send it msg.scene = {kind: \"start\"} or {kind: \"end\"} : a flow’s input is the package’s own messages, and its MQTT topics are its Broker’s. A set topic sent by wire (as from an MQTT in node) isn’t acted on: the node warns once per deploy, naming the message to send, and shows topic by wire not used on its status. Its Broker reads the topic itself; remove the MQTT in node. A Status node’s message isn’t acted on either, as the node starts as the flows start and announces as its Broker connects: it warns once per deploy and shows Status node not used . Remove the Status node."
 },
 {
  "title": "Cover controller",
  "description": "Message shapes, output ports and settings for one blind, shutter or curtain. Position-aware confirmation without fighting manual moves.",
  "url": "node-cover-controller.html",
  "text": "Message shapes, output ports and settings for one blind, shutter or curtain. Position-aware confirmation without fighting manual moves."
 },
 {
  "title": "Cover controller",
  "section": "One motor. One command owner.",
  "description": "Controls a blind, shutter or curtain in position mode or open-close mode. It confirms moves from cover reports",
  "url": "node-cover-controller.html#summary",
  "text": "Controls a blind, shutter or curtain in position mode or open-close mode. It confirms moves from cover reports, retries within its limits, and leaves a person’s move where they put it. Looking for wiring? Follow Wire a cover for the MQTT adapter connections and a working message path."
 },
 {
  "title": "Cover controller",
  "section": "Inputs",
  "description": "Requests and device observations share the same input. A position cover uses 0 for closed and 100 for open. In",
  "url": "node-cover-controller.html#inputs",
  "text": "Requests and device observations share the same input. A position cover uses 0 for closed and 100 for open. Input properties Property Type Meaning msg.payload string / number \"open\" , \"close\" , \"stop\" , a position from 0 to 100, or a preset name. An already satisfied, still target needs no command. msg.stopIfMoving boolean With true , stop if moving (including an unconfirmed move); otherwise carry out the request. msg.respectManual boolean With true , an automatic request: refused while a person’s move holds the cover (output 2 reports it failed , reason manual-hold ), not kept for later. A request without this takes control back. msg.cover object Observation, availability, startup, command result, or a full cover request. See message shapes below. msg.status from a Status node Any Not acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. Device observation · msg.cover { kind: \"observed\", position: 60, motion: \"stopped\", observedAt: \"2026-01-01T12:00:00.000Z\" } Motion is opening , closing or stopped . Optional battery and charging fields are kept as reported facts, not acted on. Other msg.cover shapes kind Other fields Use availability online Offline requests are answered unavailable without a command. The cover is re-read when it returns. startup None Read the cover again after deploy. command_result generation, ok Result from the device path; not a substitute for observed completion. set_position requestId, generation, position Full position request with its identity."
 },
 {
  "title": "Cover controller",
  "section": "Outputs",
  "description": "The port order is fixed. Three output ports Port Message Connect to 1 · Device commands msg.cover_command = {o",
  "url": "node-cover-controller.html#outputs",
  "text": "The port order is fixed. Three output ports Port Message Connect to 1 · Device commands msg.cover_command = {operation, position, requestId, generation, attempt} Position mode: set_position, stop, observe. Device adapter. For example, the shelly cover node’s input. 2 · State and results msg.theatre = {kind: \"target_state\", target: \"cover\", status, details} Debug, a cover group, or another result consumer. Contains positions and failure or manual-override details. 3 · Moving msg.payload true / false; msg.topic = \"moving\" . Sent on changes. Policies that need to react to cover motion. Completion needs a stopped target. A stopped motion report confirms the target, or it must remain at the same position for the settle time. A command echo alone does not prove that travel is finished."
 },
 {
  "title": "Cover controller",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Timing values are in milliseconds , not seconds. Mode-specific ",
  "url": "node-cover-controller.html#settings",
  "text": "Defaults below are from the editor definition. Timing values are in milliseconds , not seconds. Mode-specific settings are identified in their descriptions. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label; a new palette node starts unnamed. Area area · string Empty Required when publishing state or discovery. Cover coverType · enum position A position cover, or open-close for open, close and stop only. Presets presets · JSON object {\"partial\":60} Position mode. Names begin with a lowercase letter; use letters, digits, _ or -. Do not name one open, close or stop. Positions: 0–100. Position tolerance positionTolerance · number 2 Position mode. Allowed difference from the target in position points. From 0 to 50 . Invert positions invert · boolean false Position mode. Enable if the device reports 0 as open. Travel timeout travelTimeoutMs · milliseconds 90000 Position mode. Time limit for travel. At least 1000 . Poll interval pollMs · milliseconds 5000 Position mode. Interval between reads. At least 250 . Settle time settleMs · milliseconds 5000 Position mode. Stable-position interval for confirmation; use at least the interval between motor travel reports. At least 250 . Full travel time travelMs · milliseconds 30000 Open-close mode. Full-duration travel used when judging a reported move by time. At least 1000 . Travel margin marginMs · milliseconds 10000 Open-close mode. At least 1000 . An open-close move may take Full travel time plus this margin before it counts as failed. Maximum attempts maxAttempts · number 2 Bound on command attempts. At least 1 . Name in topics topicName · string Empty Required when publishing. Give each cover in an area its own name. Publish homeAssistant · enum off : Don’t publish Don’t publish ( off ); MQTT state ( state ): its state, position and availability, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and a cover entity announced to Home Assistant, which read that state. Not set reads as Don’t publish. A node with the older publishState or discovery switched on and no Publish is an invalid configuration: re-save this node , choosing Publish. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes and reads its set topics itself: it runs its startup each time the broker connects, reconnects included (its announcement, and whatever else its startup does), and announces everything again each time Home Assistant comes back. Needed to publish: set to publish without one, it keeps running its job but publishes nothing and reads no set topics, warning once per deploy and showing not publishing: choose a Broker ; with Don’t publish it talks no MQTT. Opening and saving the node offers the first broker in your flows. Discovery prefix discoveryPrefix · string homeassistant Nonempty prefix without MQTT wildcards. New nodes use node-based Home Assistant identifiers ( idScheme = \"node\" ). That internal marker is set when a node is added from the palette; it is not an editor setting."
 },
 {
  "title": "Cover controller",
  "section": "Optional MQTT and Home Assistant",
  "description": "Publishing and discovery are off by default. When publishing is on, set both Area and Name in topics . The bas",
  "url": "node-cover-controller.html#publishing",
  "text": "Publishing and discovery are off by default. When publishing is on, set both Area and Name in topics . The base topic is home/<area>/cover/<name> . Published state and incoming requests Topic suffix Direction Payload /state Published · retained open, closed, opening, closing or stopped, once reported. /position Published · retained Reported position, for a position cover. /availability Published · retained online or offline. /set Read by the controller OPEN, CLOSE or STOP. /position/set Read by the controller Requested position. The controller publishes these and reads its set topics itself, through its Broker , which publishing needs. A set that isn’t one (not OPEN , CLOSE or STOP , or a position outside 0 to 100) is said, in a warning once per deploy and a note on its status. Sent by wire, its set topics aren’t acted on (see By wire ). Anything else on the cover’s own topics, and any other cover’s topics ( home/<area>/cover/<name>/… ), such as their state, position and availability coming back through a wildcard subscription, is ignored, with a trace, whether or not this cover publishes. A cover group’s requests, named by their member, and a flow’s own topics are requests as before. These are requests to the controller, never direct commands through Home Assistant. Do not retain command or request messages."
 },
 {
  "title": "Cover controller",
  "section": "Open, close and stop only",
  "description": "For a motor without a reliable position, set Cover to “Open, close and stop only”. Positions and presets are i",
  "url": "node-cover-controller.html#open-close",
  "text": "For a motor without a reliable position, set Cover to “Open, close and stop only”. Positions and presets are ignored. Commands on output 1 become open , close , stop or observe . Report msg.cover = {kind: \"observed\", motion, state, observedAt} . A reported end state ( open or closed ) confirms the move. Otherwise, a move in the requested direction that stops after the full travel time is explicitly judged by travel time . Stopping early or moving the other way is treated as a person’s move. If the motor reports nothing, the result stays unconfirmed and fails with no-reports after the retry limit. Source: cover-controller editor defaults and help. The shelly cover wiring is in the cover guide ."
 },
 {
  "title": "Cover controller",
  "section": "Status",
  "description": "<target>: <phase> , such as 60: moving or stop: idle ; an open-close cover shows <position>: <phase> , with (b",
  "url": "node-cover-controller.html#status",
  "text": "<target>: <phase> , such as 60: moving or stop: idle ; an open-close cover shows <position>: <phase> , with (by travel time) when its position is worked out from the travel time. · battery N% follows when the cover reports a battery. Colour: red when failed; grey when unavailable or unconfirmed; yellow for a manual override; blue while moving; otherwise green. A ring until the cover’s first report, then a dot. invalid configuration (red ring): a setting is missing or unusable; the reason is in the log."
 },
 {
  "title": "Cover controller",
  "section": "By wire",
  "description": "Send it msg.payload \"open\" , \"close\" , \"stop\" or a position: a flow’s input is the package’s own messages, and",
  "url": "node-cover-controller.html#by-wire",
  "text": "Send it msg.payload \"open\" , \"close\" , \"stop\" or a position: a flow’s input is the package’s own messages, and its MQTT topics are its Broker’s. A set topic sent by wire (as from an MQTT in node) isn’t acted on: the node warns once per deploy, naming the message to send, and shows topic by wire not used on its status. Its Broker reads the topic itself; remove the MQTT in node. A Status node’s message isn’t acted on either, as the node runs its startup as its Broker connects: it warns once per deploy and shows Status node not used . Remove the Status node."
 },
 {
  "title": "Cover group",
  "description": "Message shapes, output ports and settings for moving several covers as one. Ready only when every member confirms; otherwise it says which did what.",
  "url": "node-cover-group.html",
  "text": "Message shapes, output ports and settings for moving several covers as one. Ready only when every member confirms; otherwise it says which did what."
 },
 {
  "title": "Cover group",
  "section": "Several covers. One honest answer.",
  "description": "Moves several covers as one, such as the left and right of a curtain: one request goes to every member, each u",
  "url": "node-cover-group.html#summary",
  "text": "Moves several covers as one, such as the left and right of a curtain: one request goes to every member, each under its own request ID, and the group reports how far it got. In the palette it is cover group under home covers ; on the canvas it shows its name, or “<area> cover group”, or “cover group”. A cover group has no MQTT topics or Home Assistant entity of its own: Home Assistant can group the covers’ entities itself. Looking for wiring? Follow Wire a cover , and see the Cover pair example for a group of two."
 },
 {
  "title": "Cover group",
  "section": "Inputs",
  "description": "Requests and member answers share the same input. Input properties Property Type Meaning msg.payload string / ",
  "url": "node-cover-group.html#inputs",
  "text": "Requests and member answers share the same input. Input properties Property Type Meaning msg.payload string / number A cover request: \"open\" , \"close\" , \"stop\" , a position or a preset name. Each member gets the same request. msg.stopIfMoving boolean Passed on to each member, as for a cover controller . msg.respectManual boolean Passed on to each member, as for a cover controller. msg.source string, optional Who asked, such as \"button\" : passed on to each member, which reports it in its results’ details.source . msg.theatre object A member’s result: wire each member cover controller’s second output back into the group. Other state from a cover controller, and its moving signal, are ignored. msg.status from a Status node object Not a request: ignored, never sent to the covers, and said once per deploy, in a warning and a note on the status."
 },
 {
  "title": "Cover group",
  "section": "Outputs",
  "description": "Output 1 is the group’s result, then one output per member in the order of Members , each labelled with its na",
  "url": "node-cover-group.html#outputs",
  "text": "Output 1 is the group’s result, then one output per member in the order of Members , each labelled with its name. Changing Members changes the number of outputs, and the editor moves each member’s wire with its name. Output ports Port Message Connect to 1 · Group result msg.theatre = {kind: \"target_state\", target: \"cover\", status, details} Debug, or another result consumer. 2 and on · One per member That member’s request, with its own coverRequestId and msg.topic naming the member. stopIfMoving , respectManual and msg.source are passed on. That member’s cover controller input. No switch node is needed. transitioning when a request goes out and at each member answer while any member has not settled. ready only when every member confirms. Once every member has settled with any not ready, failed with reason partial (some confirmed) or none-confirmed , and details.members saying what each did. A member silent at the Answer deadline counts as no-answer . A new request first answers the open one failed with reason superseded . A cover controller answers the request even when it doesn’t carry it out, with the reason."
 },
 {
  "title": "Cover group",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. The deadline is in seconds . Editor settings and exact defaults",
  "url": "node-cover-group.html#settings",
  "text": "Defaults below are from the editor definition. The deadline is in seconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Area area · string Empty Optional; labels the node and its traces. Members members · JSON array [\"left\",\"right\"] At least two unique names, each lowercase, starting with a letter, with letters, digits, _ or - . Each name gets its own output. Answer deadline (s) deadlineSeconds · number 120 How long members have to answer before a silent one counts as no-answer . At least 1. The hidden outputs key is internal: the editor keeps the output count (default 3) and a map of how each member’s port moved when Members changes, as the core switch node does. It is not an editor setting."
 },
 {
  "title": "Cover group",
  "section": "Status",
  "description": "The node status shows idle before the first request, then <ready>/<members> confirmed : green when every membe",
  "url": "node-cover-group.html#status",
  "text": "The node status shows idle before the first request, then <ready>/<members> confirmed : green when every member is ready, blue otherwise, including idle."
 },
 {
  "title": "Cover comfort policy",
  "description": "Messages and settings for the node that keeps a room cool in summer and warm in winter with one cover: shut against the sun when it's hot, open to it when it's cold, closed at night, and never below a safe position while the window is open.",
  "url": "node-cover-comfort-policy.html",
  "text": "Messages and settings for the node that keeps a room cool in summer and warm in winter with one cover: shut against the sun when it's hot, open to it when it's cold, closed at night, and never below a safe position while the window is open."
 },
 {
  "title": "Cover comfort policy",
  "section": "One cover. Cool in summer, warm in winter.",
  "description": "A cover is the cheapest heating and cooling a house has. The cover comfort policy decides where one cover shou",
  "url": "node-cover-comfort-policy.html#summary",
  "text": "A cover is the cheapest heating and cooling a house has. The cover comfort policy decides where one cover should be from the sun on its window, the room’s and outdoor temperatures, the window’s contact and the house’s wake and bed times, and asks its cover controller to move only when that changes. In the palette it is cover comfort under home covers . One policy per cover: a blind and curtains on one window each get their own. A new policy starts in a dry run : its status says what it would do and why, and it moves nothing. Set Mode to On when you’re happy with what it says."
 },
 {
  "title": "Cover comfort policy",
  "section": "What it decides",
  "description": "Highest first: The window. While its contact reads open, it asks for nothing below the Safe position , and a w",
  "url": "node-cover-comfort-policy.html#rules",
  "text": "Highest first: The window. While its contact reads open, it asks for nothing below the Safe position , and a window opened with the cover lower raises it. While the contact is unavailable or hasn’t reported since a start, it may be open: the policy asks for nothing below where the cover is (up to the safe position) and raises nothing, so a dead sensor never raises a closed blind. A cover you moved stays where you put it while the window is open; your own buttons and Home Assistant are never stopped. A window that was open must read closed for a minute before the cover goes lower, so a flapping contact can’t drive it. Your move. A request it didn’t send (a button, Home Assistant) or a hold the controller latched (a hand on the cover) wins until the phase changes: the morning, the evening or bedtime. While the window is open it lasts until the window is shut. Night , from the earlier of sunset and bedtime to the later of sunrise and wake: the Night position . Hot , with the sun on the glass: the Shade position . Hot is the room above the comfort band, or outdoors above it unless the room is cold. Cold , with the sun on the glass: fully open, for its warmth. Otherwise, by day: open, for light. The sun is on the glass while it is within 80° of the window’s Facing and above Sun clears at , as seen through the atmosphere. Temperatures and the sun’s edges have a margin before a decision flips, so a reading at the band’s edge doesn’t make it hunt. It moves at most once in Between moves , and Moves a day times a day (the window, the night and a new phase excepted), for battery motors. A cover that only opens and closes doesn’t shade, closes for the night, and opens where it must stay above the safe position. After a start it reads the cover and the window first (or waits five minutes), then goes to where it wants the cover now, without replaying what it missed. Its state survives a redeploy with a context store configured (see Set up a file context store )."
 },
 {
  "title": "Cover comfort policy",
  "section": "Inputs",
  "description": "Input messages Message Payload Meaning msg.theatre , a cover’s target_state The cover controller’s state outpu",
  "url": "node-cover-comfort-policy.html#inputs",
  "text": "Input messages Message Payload Meaning msg.theatre , a cover’s target_state The cover controller’s state output Wire the controller’s state output (its output 2) back in: where the cover is, and whose request it follows. msg.source = \"room-temperature\" °C, or in msg.unit The room’s temperature. A reading older than two hours isn’t used. msg.source = \"outdoor-temperature\" °C, or in msg.unit Outdoors: counts as hot above the band, and stands in for a missing or stale room reading. msg.source = \"window\" , or \"contact\" from a zigbee2mqtt sensor ’s output 3 \"open\" , \"closed\" , \"unavailable\" , true or false The window’s contact; true is open. msg.source = \"enabled\" true or false Switches the policy on or off. Off, it asks nothing. A temperature’s msg.unit follows the readings contract : fahrenheit is converted to °C, celsius or no unit is °C (the labels °C and °F are taken too, as they were before 7.8), and any other unit is refused (its status says so, with a warning once per deploy), so a reading is never misread as °C. Anything else isn’t acted on: it warns once per deploy and says so on its status."
 },
 {
  "title": "Cover comfort policy",
  "section": "Outputs",
  "description": "Output messages Port Message Connect to 1 · Requests msg.payload a position from 0 (closed) to 100 (open), res",
  "url": "node-cover-comfort-policy.html#outputs",
  "text": "Output messages Port Message Connect to 1 · Requests msg.payload a position from 0 (closed) to 100 (open), respectManual: true , its own source , and msg.comfort = {rule, reason} . Nothing in a dry run. The cover controller’s input."
 },
 {
  "title": "Cover comfort policy",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Positions are 0 closed to 100 open. Editor settings and exact d",
  "url": "node-cover-comfort-policy.html#settings",
  "text": "Defaults below are from the editor definition. Positions are 0 closed to 100 open. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Its label; without one, its area and cover name. Mode mode · string dry-run dry-run says what it would do and moves nothing; on moves the cover. Location location · home-location None Required: a home location , for the sun. Facing facing · number Empty Required: the compass bearing out of the window, 0 north, 90 east, 180 south, 270 west. Sun clears at minElevation · number 5 Degrees the sun must be above the horizon to be on the glass, over trees or roofs. Schedule houseSchedule · home-house-schedule None A house schedule whose wake and bed times it follows; none: its own. Wake time wakeTime · string 07:00 Its own wake time, with no schedule, in the Node-RED host’s local time. Bed time bedTime · string 23:00 Its own bed time, with no schedule; before noon means after midnight. Comfort from comfortLow · number 19 °C: below this it’s cold. Comfort to comfortHigh · number 23 °C: above this it’s hot. Must be above Comfort from. Takes positions positions · boolean true Off for a cover that only opens and closes. Shade position shadePosition · number 20 Where it shades. Night position nightPosition · number 0 Where it is at night. Window contact hasContact · boolean true Off for a window with no contact: then the window rule doesn’t apply. On, a contact not yet read or unavailable counts as an open window. Safe position safePosition · number 80 The lowest it asks for while the window is open. Between moves dwellMinutes · number 30 Minutes after a move before the next comfort move. Moves a day dailyCap · number 6 Moves a day after which comfort moves stop until tomorrow; its status says so. Area area · string Empty Needed only to publish: names its topics. Cover name coverName · string Empty Needed only to publish: names its topics, home/<area>/cover-comfort/<cover name>/… . Publish homeAssistant · string off off , state or discovery . Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes and reads its switch. Discovery prefix discoveryPrefix · string homeassistant Home Assistant’s discovery prefix. Its Home Assistant entities are named after the node ( idScheme = \"node\" ). That is not an editor setting."
 },
 {
  "title": "Cover comfort policy",
  "section": "MQTT and Home Assistant",
  "description": "With Publish on and a Broker, it publishes home/<area>/cover-comfort/<cover name>/enabled/state ( ON or OFF ) ",
  "url": "node-cover-comfort-policy.html#publishing",
  "text": "With Publish on and a Broker, it publishes home/<area>/cover-comfort/<cover name>/enabled/state ( ON or OFF ) and …/reason/state (what its status says), retained, with availability; it reads …/enabled/set : ON or OFF ; anything else is said, in a warning once per deploy and set not ON or OFF on its status. With discovery, Home Assistant shows a Cover comfort switch and a Cover comfort reason sensor on the policy’s own device."
 },
 {
  "title": "Cover comfort policy",
  "section": "Status",
  "description": "What it wants and why, as Home Assistant’s reason: shading: sun on the glass, 24.1 °C , window sensor unavaila",
  "url": "node-cover-comfort-policy.html#status",
  "text": "What it wants and why, as Home Assistant’s reason: shading: sun on the glass, 24.1 °C , window sensor unavailable: no lower than 80% , held: moved by hand until 21:21 , night , off . In a dry run it starts dry run and uses a ring. Yellow while it holds for your move, blue for the window, grey when off."
 },
 {
  "title": "Theatre activity controller",
  "description": "Message shapes, output ports and settings for the node that owns the whole theatre’s activity. One request drives every target, and the activity is ready only on fresh evidence from each one.",
  "url": "node-theatre-activity-controller.html",
  "text": "Message shapes, output ports and settings for the node that owns the whole theatre’s activity. One request drives every target, and the activity is ready only on fresh evidence from each one."
 },
 {
  "title": "Theatre activity controller",
  "section": "One activity. Five targets.",
  "description": "Owns the theatre’s latest-request-wins activity state, such as tv or off . It turns an activity intent into on",
  "url": "node-theatre-activity-controller.html#summary",
  "text": "Owns the theatre’s latest-request-wins activity state, such as tv or off . It turns an activity intent into one semantic command per target (display, AVR, source, lighting and backlighting) and aggregates the generation-scoped target_state evidence each target controller reports back. It never talks to a device: each target controller and its transport do that. In the palette it is theatre activity under home theatre ; on the canvas it shows its name, or theatre activity when unnamed. Looking for wiring? Follow Home theatre for the state contract, the routing switch and the target controllers around this node."
 },
 {
  "title": "Theatre activity controller",
  "section": "Inputs",
  "description": "Every input is msg.theatre with a kind . A message without msg.theatre , such as a target controller’s own msg",
  "url": "node-theatre-activity-controller.html#inputs",
  "text": "Every input is msg.theatre with a kind . A message without msg.theatre , such as a target controller’s own msg.avr or msg.display events on the same wire, is passed over, so each target controller’s state output (output 2; the display controller’s output 1) can be wired straight back here. Any other message without msg.theatre isn’t acted on, and is said: a warning once per deploy and input not understood on its status. msg.theatre kinds kind Other fields Use intent requestId, generation, activity , optional requestedAt Start an activity. activity must be a configured profile, generation a positive integer. Usually comes from the theatre state contract’s output 1. target_state target, generation, status, observedAt , optional classification, failure, details A target controller’s progress. Reports for another generation are ignored. startup , refresh None Ask every target to report again. With no activity in hand it probes the targets and starts recovery. recover reason ( startup or manual_override ), observations Physical evidence per target, {observedAt, values} , for adopting an activity without commands. target_observation target, observedAt, values A target controller’s answer to the recovery probe: what its device shows. Ignored unless the node is recovering. tick optional generation Sent by the node itself on its timer; you don’t need to send it. Target status is one of discovering , transitioning , confirming , ready , waiting_for_source , failed or unavailable . A classification of manual_override or drift marks a change the theatre didn’t make. An intent is a duplicate only of the request in hand: the same requestId , generation and activity sends no commands. A different request whose generation is already taken gets the next free generation when its number is newer than any proposed before (as after a recovery); otherwise an older generation is rejected as stale-generation , and the current one as request-conflict or generation-conflict . Nothing remembers earlier requestId s, so an older one sent again with a new generation is a new request. Activity intent · msg.theatre { kind: \"intent\", requestId: \"example-request-1\", generation: 1, activity: \"tv\" }"
 },
 {
  "title": "Theatre activity controller",
  "section": "Outputs",
  "description": "The port order is fixed. Commands go out on output 1; everything the theatre knows goes out on output 2. Two o",
  "url": "node-theatre-activity-controller.html#outputs",
  "text": "The port order is fixed. Commands go out on output 1; everything the theatre knows goes out on output 2. Two output ports Port Message Connect to 1 · Semantic target commands msg.theatreCommand = {target, kind, requestId, generation, …} . kind is intent or refresh ; the rest is the profile’s values for that target. A switch on theatreCommand.target ( display , avr , source , lighting , backlighting ), then a change node per target that moves it to msg.display , msg.avr , msg.sourceCapability , msg.activityLighting or msg.backlighting . 2 · Activity state and events msg.theatre : first a complete {kind: \"state\", …} snapshot, then any events. The theatre state contract’s input, which publishes the snapshot as retained MQTT state. The snapshot carries area, requestId, generation, desiredActivity, requestedAt, currentActivity, phase, availability, transitionStartedAt, transitionCompletedAt, targets, failure, degraded and metrics . availability is unknown , available , degraded or unavailable . Events after the snapshot have kind ready , failed , waiting_for_source , manual_override , drift , superseded , rejected , recovery_required , recovery_adopted , recovery_unknown or recovery_ambiguous , each with area, requestId, generation, activity . A refresh carries the activity’s values. A refresh command holds the same wanted values as the intent, so a target controller that started with nothing saved can adopt them and read its device instead of staying idle."
 },
 {
  "title": "Theatre activity controller",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact d",
  "url": "node-theatre-activity-controller.html#settings",
  "text": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Area area · string Empty Optional; copied into the snapshot and events. Freshness ms freshnessMs · number 30000 How long a target report counts as fresh; at least 1000. The node ticks at half this, and refreshes a settled target at half this. Profiles JSON activityProfiles · JSON object {} Activity name to its values for every target. Required: an empty object is an invalid configuration."
 },
 {
  "title": "Theatre activity controller",
  "section": "Activity profiles",
  "description": "Each activity name is lowercase, starting with a letter ( a-z , digits, _ , - ). Each profile defines all five",
  "url": "node-theatre-activity-controller.html#profiles",
  "text": "Each activity name is lowercase, starting with a letter ( a-z , digits, _ , - ). Each profile defines all five targets. Display and AVR values are passed through to their controllers; source, lighting and backlighting are checked. Profiles JSON · from the example flow { \"off\": {\"display\": {\"mode\": \"off\"}, \"avr\": {\"power\": \"standby\"}, \"source\": {\"action\": \"deactivate\", \"readiness\": \"optional\"}, \"lighting\": {\"profile\": \"off\"}, \"backlighting\": {\"power\": \"off\"}}, \"tv\": {\"display\": {\"mode\": \"tv\"}, \"avr\": {\"power\": \"on\", \"source\": \"shield\"}, \"source\": {\"action\": \"activate\", \"sourceId\": \"streamer\", \"readiness\": \"required\"}, \"lighting\": {\"profile\": \"tv\"}, \"backlighting\": {\"power\": \"on\"}} } source.action is activate or deactivate ; activate needs a sourceId . A deactivate without one is sent the previous activity’s source. source.readiness is required (the activity waits for the source) or optional (a missing source only degrades it). lighting.profile names a profile in the activity lighting controller. backlighting.power is on or off ."
 },
 {
  "title": "Theatre activity controller",
  "section": "When an activity is ready",
  "description": "Display, AVR and backlighting are required: each needs a fresh ready report. A fresh failed or unavailable rep",
  "url": "node-theatre-activity-controller.html#readiness",
  "text": "Display, AVR and backlighting are required: each needs a fresh ready report. A fresh failed or unavailable report from one of them fails the activity. Lighting is always optional, and the source is optional or required per profile; an optional target that isn’t ready shows in degraded instead of blocking, as does lighting that is ready without lights that never reported (reason unobserved ). A required source that isn’t ready holds the phase at waiting_for_source . A fresh manual_override report from a target puts the theatre in manual_override without corrective commands; a newer request resumes automation, and so does the target reporting ready again (the receiver and the backlight do once their device is back as wanted). A source the profile marks optional is the exception: its manual override shows in degraded , and the activity stays as it is. The manual_override event is sent once, when a target’s classification changes to it, not on each report while it stays so. Once ready, a target that is only due for re-confirmation keeps the activity ready and shows as stale in degraded . An unanswered refresh is re-sent up to three attempts in all; after that the target is reported as not responding ( no-response ) and is still asked once per freshness window. A target that has sent nothing at all for the request in hand is asked the same way once the request is half a freshness window old, so a silent target is never waited on for ever: a required one fails the activity with no-response , an optional one shows as degraded."
 },
 {
  "title": "Theatre activity controller",
  "section": "Startup and recovery",
  "description": "On startup with an activity in hand, it refreshes every target and confirms again. Without one (a redeploy or ",
  "url": "node-theatre-activity-controller.html#recovery",
  "text": "On startup with an activity in hand, it refreshes every target and confirms again. Without one (a redeploy or restart with no context store), it sends probe refreshes to every target, emits recovery_required and enters recovering . The display, AVR, source and backlighting controllers answer a probe, when they have no request of their own, by reading their devices and reporting what they show on their output 2, which already goes back to this node: msg.theatre = {kind: \"target_observation\", target, observedAt, values} , in the profiles’ terms (display {mode} , from the display controller’s own modes; AVR {power, source, mainZone} ; source {action: \"activate\", sourceId} for the one active source, {action: \"deactivate\"} when all are inactive, or {} ; backlighting {power} ). Once all four have answered, or the probes run out, it recovers from them, as from a msg.theatre = {kind: \"recover\", reason, observations} message, which still works. When the fresh display, AVR, source and backlighting evidence matches exactly one profile, that activity is adopted without commands ( recovery_adopted ). A source the profile marks optional isn’t compared, so off is recovered with a media player left awake; it is left as it is, never commanded, and shows in degraded until it reports ready. After a start with nothing saved, a target that can’t be asked, such as a backlight that only reports when it changes, needn’t answer: once the probes run out, the controller recovers from the targets that answered, provided the display and the AVR are among them (they tell activities apart, and both can always be read) and exactly one profile matches every target that answered. A target that didn’t answer is unobserved : the activity is ready with it listed in degraded (reason unobserved ) until it reports. With no evidence, or more than one match, the activity is unknown , the phase is idle and nothing is commanded until the next request ( recovery_unknown ), so a restart never switches a running activity off. After a cold start, the devices say what is running. Wired as in the example, the theatre shows the activity the devices are in within seconds of a restart with nothing saved, and commands nothing. Lighting isn’t read: an adopted activity leaves the room’s lights as they are. A file context store still keeps the activity, and its counters, across restarts."
 },
 {
  "title": "Theatre activity controller",
  "section": "Status",
  "description": "The node status reads <activity>: <phase> , or <activity>: <reason> when failed, with none when no activity is",
  "url": "node-theatre-activity-controller.html#status",
  "text": "The node status reads <activity>: <phase> , or <activity>: <reason> when failed, with none when no activity is in hand. Status appearance by phase Phase Appearance idle Grey dot transitioning Blue dot confirming Blue ring waiting_for_source , recovering , manual_override Yellow ring ready Green dot failed Red ring Any other, such as preparing Grey ring"
 },
 {
  "title": "Theatre state contract",
  "description": "Message shapes, output ports and settings for the bridge between MQTT activity requests and the theatre activity controller. It passes requests in and publishes the controller’s truth as retained state.",
  "url": "node-theatre-state-contract.html",
  "text": "Message shapes, output ports and settings for the bridge between MQTT activity requests and the theatre activity controller. It passes requests in and publishes the controller’s truth as retained state."
 },
 {
  "title": "Theatre state contract",
  "section": "Requests in. Retained truth out.",
  "description": "Turns non-retained MQTT activity requests into activity intents for the theatre activity controller , and publ",
  "url": "node-theatre-state-contract.html#summary",
  "text": "Turns non-retained MQTT activity requests into activity intents for the theatre activity controller , and publishes that controller’s state snapshots as retained MQTT topics, with an operational SLO and, optionally, Home Assistant discovery. Home Assistant is only a panel: its activity selector publishes a request, and the theatre does the rest. In the palette it is theatre contract under home theatre ; on the canvas it shows its name, or theatre state contract when unnamed. Looking for wiring or the full topic list? Follow Home theatre for the wiring, and the Theatre MQTT contract for every topic and payload."
 },
 {
  "title": "Theatre state contract",
  "section": "Inputs",
  "description": "Three kinds of message share the input. Anything else is ignored. Input messages Message Shape Use Activity re",
  "url": "node-theatre-state-contract.html#inputs",
  "text": "Three kinds of message share the input. Anything else is ignored. Input messages Message Shape Use Activity request, from a flow msg.theatre = {kind: \"request\", requestId, activity} , optional requestedAt Taken exactly as a request on the topic, below, with no topic. Activity request, from Home Assistant msg.topic = \"<base>/request\" , msg.payload = {requestId, activity} , optional requestedAt Read from its Broker; sent by wire, not acted on (see By wire ). activity must be in Activities JSON . A retained request is inert. Only the latest request’s requestId is recognised: sent again, it is passed on unchanged, and reusing it for another activity is an error. An older requestId sent again is a new request with the next generation. Controller state msg.theatre = {kind: \"state\", …} The activity controller’s output 2. A snapshot older than the request in hand is ignored. Startup msg.theatreStateContract = {kind: \"startup\"} Publish (or, with discovery off, clear) the discovery entries and online again. msg.status from a Status node Any Not acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. A requestId starts with a letter or digit and holds up to 128 letters, digits, . , _ , : or - ."
 },
 {
  "title": "Theatre state contract",
  "section": "Outputs",
  "description": "One output port Port Message Connect to 1 · Activity requests msg.theatre = {kind: \"intent\", requestId, genera",
  "url": "node-theatre-state-contract.html#outputs",
  "text": "One output port Port Message Connect to 1 · Activity requests msg.theatre = {kind: \"intent\", requestId, generation, activity, requestedAt} ; each new request takes the next generation. The theatre activity controller’s input."
 },
 {
  "title": "Theatre state contract",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. The latency budget is in milliseconds . Editor settings and exa",
  "url": "node-theatre-state-contract.html#settings",
  "text": "Defaults below are from the editor definition. The latency budget is in milliseconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label; a new palette node starts unnamed. Area area · string Empty Names the default base topic home/<area>/theatre ; needs a letter or digit. Required when Base topic is empty, or with discovery on for a contract saved before node-based IDs. With discovery on it is suggested to Home Assistant as the device’s area. Display name displayName · string Empty Names the Home Assistant device; empty means the area. Needed when discovery is on. Base topic baseTopic · string Empty Empty means home/<area>/theatre . No + or # . Publish homeAssistant · enum MQTT state, for a new node MQTT state ( state ): its activity, readiness, request and snapshot topics and its availability, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and the activity selector and status sensors announced to Home Assistant, which read that state. It always publishes its state, so there is no Don’t publish. With Publish not set, it reads its Home Assistant discovery setting ( discovery ): off is MQTT state, on is MQTT state and Home Assistant discovery, and neither set (stored null ) is MQTT state and Home Assistant discovery. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes and reads its request topic itself: it runs its startup each time the broker connects, reconnects included (its announcement, and whatever else its startup does), and announces everything again each time Home Assistant comes back. It always publishes: without one, it keeps running its job but publishes nothing and reads no set topics, warning once per deploy and showing not publishing: choose a Broker . Opening and saving the node offers the first broker in your flows. Discovery prefix discoveryPrefix · string homeassistant Home Assistant’s discovery prefix; no + or # . Activities JSON activities · JSON array [] Activities a request may name, unique lowercase identifiers, such as [\"off\",\"tv\"] . Required: an empty list is an invalid configuration. SLO window sloWindowSize · number 20 Outcomes kept for the operational SLO. Minimum samples sloMinimumSamples · number 5 Outcomes needed before normal evaluation. Latency budget (ms) sloLatencyBudgetMs · number 60000 Transition latency budget. Success objective (%) sloSuccessObjectivePct · number 95 Success rate objective. For a node added from the palette, Area is required only when Base topic is empty. A contract saved before node-based IDs also needs it while discovery is on. The contract in the imported Home theatre activity.json example has neither set, so it is invalid until you set an Area (or a Base topic). New nodes name their Home Assistant entities after the node ( idScheme = \"node\" ), so renaming the area keeps them. A contract saved before that setting has idScheme unset and keeps its area-named entities. That internal marker is set when a node is added from the palette; it is not an editor setting."
 },
 {
  "title": "Theatre state contract",
  "section": "MQTT and Home Assistant",
  "description": "Requests arrive on <base>/request and must not be retained. Each controller snapshot is published, retained, t",
  "url": "node-theatre-state-contract.html#publishing",
  "text": "Requests arrive on <base>/request and must not be retained. Each controller snapshot is published, retained, topic by topic as it changes, under <base>/ : desired , current , phase , transition , failure , readiness , metrics , slo , slo/breach and health/<target> . Each topic is published only when its payload changes, leaving aside the fields that only say when or how long ago something was seen ( observedAt , evaluatedAt , and in metrics each target’s observationAgeMs ): a steady activity whose targets keep re-confirming publishes nothing new, so Home Assistant records no change for every refresh. A target’s health therefore keeps the time it last changed, not the time it was last confirmed; a target that stops answering is still shown, as readiness going degraded with the target named stale or no-response in transition . Each startup, and with a Broker each connect, publishes every topic again with the next snapshot, in case the broker lost them. An accepted request immediately publishes desired , phase requested , an empty failure and readiness unknown . Once the flows start it publishes a retained online on <base>/availability , and offline as it stops. These get through only when this node is redeployed on its own, so also set the MQTT broker node’s Birth message to online and its Close and Will messages to offline , all retained, on the same topic ( Upgrading from 2.x ). Payloads and entity details are on the Theatre MQTT contract page. With discovery on, it announces a Requested activity select and sensors for current activity, phase, readiness, failure, transition latency, operational SLO, an SLO breach binary sensor and one health sensor per target, once the flows start and again at each startup message. Switched off, the next startup message clears them."
 },
 {
  "title": "Theatre state contract",
  "section": "Status",
  "description": "The node status reads <activity> · <generation> for the latest request, or waiting for state before one. It is",
  "url": "node-theatre-state-contract.html#status",
  "text": "The node status reads <activity> · <generation> for the latest request, or waiting for state before one. It is a blue dot after passing on a request, a green dot after publishing, and a grey ring otherwise."
 },
 {
  "title": "Theatre state contract",
  "section": "By wire",
  "description": "Send it msg.theatre = {kind: \"request\", requestId, activity} (optionally requestedAt ), the same as the reques",
  "url": "node-theatre-state-contract.html#by-wire",
  "text": "Send it msg.theatre = {kind: \"request\", requestId, activity} (optionally requestedAt ), the same as the request topic’s JSON: a flow’s input is the package’s own messages, and its MQTT topics are its Broker’s. A request topic sent by wire (as from an MQTT in node) isn’t acted on: the node warns once per deploy, naming the message to send, and shows topic by wire not used on its status. Its Broker reads the topic itself; remove the MQTT in node. A Status node’s message isn’t acted on either, as the node runs its startup as its Broker connects: it warns once per deploy and shows Status node not used . Remove the Status node."
 },
 {
  "title": "Display mode controller",
  "description": "Message shapes, output ports and settings for the TV, projector and projector screen. One request picks off, TV or projector, and the node confirms each device from fresh readings.",
  "url": "node-display-mode-controller.html",
  "text": "Message shapes, output ports and settings for the TV, projector and projector screen. One request picks off, TV or projector, and the node confirms each device from fresh readings."
 },
 {
  "title": "Display mode controller",
  "section": "TV, projector and screen as one display",
  "description": "Owns Sony Bravia TV power, projector lamp power and projector-screen position for the modes off , tv and proje",
  "url": "node-display-mode-controller.html#summary",
  "text": "Owns Sony Bravia TV power, projector lamp power and projector-screen position for the modes off , tv and projector . In the palette it is display under home theatre ; on the canvas it shows its name, or “<area> display mode”. Switching between the TV and the projector is make before break: for the projector, the lamp starts and warms up, then the screen opens, and the TV goes to standby last; for the TV, it comes on before the projector shuts down and the screen closes. If the projector fails to start, the TV is left on. A projector warming up or cooling down finishes before a newer request changes it. Looking for wiring? Follow Home theatre for how a theatre activity routes its display commands to this node and reads its results back."
 },
 {
  "title": "Display mode controller",
  "section": "Inputs",
  "description": "Requests and readings arrive as msg.display ; the device nodes on its device output answer on their own proper",
  "url": "node-display-mode-controller.html#inputs",
  "text": "Requests and readings arrive as msg.display ; the device nodes on its device output answer on their own properties (below). A theatre activity controller sends msg.theatreCommand with target: \"display\" ; your flow routes it here as msg.display , as the example activity flow does with a switch node and a change node. msg.display shapes kind Other fields Use intent requestId, generation, mode Asks for off , tv or projector . An older generation is rejected with stale-generation . startup None After a deploy: query every owned device and reconcile the saved intent. refresh requestId, generation, mode (optional) Re-confirm a settled display from fresh readings. With no request ( requestId null, generation 0: the activity controller’s probe after a start with nothing saved) and none of its own, it queries the TV, screen and projector, then answers on output 1 with msg.theatre = {kind: \"target_observation\", target, observedAt, values} , where values is {mode} : the one mode they show, by the same rules this node uses to confirm a mode, or null , and commands nothing. observed device: \"projector\", power or watts ; optional observedAt, source The projector’s power from your own meter or adapter. A sony bravia node answers the TV’s commands the same way: {kind: \"observed\", device: \"tv\", power} , or {kind: \"transport_failed\", device: \"tv\", operation, reason} when a call fails. Device node answers on their own properties Property From Use msg.cover The screen’s cover node, such as shelly cover The screen’s position and state, and a failed command, read as the screen’s. Ignored when the message also carries msg.display . msg.power = {kind: \"observed\", watts} A power meter node: shelly power or zigbee2mqtt power The projector’s power, read against Projector on watts and Projector standby watts . Ignored when the message also carries msg.display . Display request · msg.display { kind: \"intent\", requestId: \"example-display-1\", generation: 1, mode: \"tv\" }"
 },
 {
  "title": "Display mode controller",
  "section": "Outputs",
  "description": "Its device output (output 2) carries every device’s commands: the TV’s, the screen’s and the projector meter’s",
  "url": "node-display-mode-controller.html#outputs",
  "text": "Its device output (output 2) carries every device’s commands: the TV’s, the screen’s and the projector meter’s to their device nodes, and the projector’s set_power to a broadlink ir node. The node connects to no device itself. Two output ports Port Message Connect to 1 · State and results Observed state plus ready, manual-override, failed, rejected and superseded results, and msg.theatre target state. Straight back to the theatre activity controller’s input. 2 · Device commands The screen’s cover commands: msg.cover_command , with msg.payload its operation. The TV’s commands: msg.display_command (device tv , operation query_power with msg.payload = \"query\" , or set_power with msg.payload = \"set\" ). The projector’s power queries: msg.payload = \"query\" and msg.power = {kind: \"read\"} when a fresh projector reading is needed. The projector’s msg.display_command = {device: \"projector\", operation: \"set_power\", power} . A sony bravia node for the TV, a cover node such as shelly cover for the screen, and a power meter node, such as a zigbee2mqtt power node, for the projector, with their outputs wired back into this node; and a broadlink ir node for the projector’s power. Each acts only on its own device’s commands."
 },
 {
  "title": "Display mode controller",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact d",
  "url": "node-display-mode-controller.html#settings",
  "text": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Area area · string Empty The area the display belongs to; used in the canvas label. Screen viewing position screenOpenPosition · number Empty Percentage of travel for projector mode, above 0 and up to 100. Empty: the screen’s own open command. Screen position tolerance screenTolerance · number 2 How close to the viewing position confirms the screen. Not below 0 . Confirmation poll milliseconds pollMs · number 2000 How often devices are read while a change is confirmed. At least 250 . Query timeout milliseconds queryTimeoutMs · number 5000 How long a device has to report before it is asked again. At least 1000 . TV confirmation timeout tvTimeoutMs · number 30000 How long the TV has to confirm its power. At least 1000 . Screen movement timeout screenTimeoutMs · number 65000 How long the screen has to reach its position. At least 1000 . Projector warm-up timeout projectorWarmupMs · number 60000 How long the lamp has to report on. At least 1000 . Projector minimum warm-up projectorMinimumWarmupMs · number 15000 The least time the lamp is given to warm up. From 0 up to Projector warm-up timeout . Projector shutdown confirm delay projectorShutdownConfirmMs · number 5000 Unused, with no row in the dialog: the broadlink ir node makes the confirm press itself, after its Confirm press after . Projector cool-down timeout projectorCooldownMs · number 120000 How long the lamp has to report standby. At least 1000 . Maximum idempotent attempts maxAttempts · number 2 Attempts in all, for a command or a reading, before the request fails. At least 1 . Projector on watts projectorOnWatts · number 20 A reading at or above this is on. Projector standby watts projectorOffWatts · number 10 A reading at or below this is standby. Projector power is fallback projectorPowerFallback · boolean false Counts the projector’s infrared power in activity metrics. Transport timeout milliseconds transportTimeoutMs · number 5000 Unused, with no row in the dialog: the node connects to no device itself. Each device node has its own timeout."
 },
 {
  "title": "Display mode controller",
  "section": "Projector power",
  "description": "A power meter node on its device output reports it, or report the projector from any meter or adapter: msg.dis",
  "url": "node-display-mode-controller.html#projector-power",
  "text": "A power meter node on its device output reports it, or report the projector from any meter or adapter: msg.display = {kind: \"observed\", device: \"projector\", power: \"on\"} with \"on\" , \"standby\" or \"transitioning\" in lower case, or a meter’s reading as watts: 140 , read against the on and standby watts. A power meter node, a zigbee2mqtt power node on the projector’s plug or a shelly power node on its Shelly switch, wires straight in: its msg.power = {kind: \"observed\", watts} counts as the projector’s reading. Wire its device output into it, and the node asks it for a reading when it needs one. A smart plug’s own ON and OFF describe its socket, not the lamp, so send its power in watts instead. A lamp \"transitioning\" , or watts between the two thresholds, keeps its last settled state while it warms or cools. The node needs a fresh projector reading at every request and while it confirms a change, and asks for one on its device output. Wire that output to the device nodes (sony bravia, the screen’s cover node, and a power meter node: zigbee2mqtt power or shelly power, which answers msg.power = {kind: \"read\"} ), each wired back into the controller. A device that hasn’t reported within the query timeout is asked again, up to Maximum idempotent attempts in all; then the request fails with reason no-reading , naming the device. This applies to every device. Query timeout × Maximum attempts Keep each device node’s own timeout, such as the sony bravia node’s Timeout , below Query timeout milliseconds , so a slow device’s answer arrives before it is asked again."
 },
 {
  "title": "Display mode controller",
  "section": "Screen viewing position",
  "description": "Set: projector mode opens the screen to that percentage of its travel and confirms it within Screen position t",
  "url": "node-display-mode-controller.html#screen",
  "text": "Set: projector mode opens the screen to that percentage of its travel and confirms it within Screen position tolerance . Empty (the default for a new node): the screen’s own open command, confirmed when the screen reports itself fully open. A node saved with a position keeps it. Other modes close the screen with its own close, which runs to the end and restores a position the screen has lost. The screen must be calibrated: a screen that isn’t fails every request with reason not-calibrated , and its shelly cover node’s status says not calibrated: calibrate it in the Shelly app; that needs power metering . A Shelly calibrates only on a channel that meters power. With a viewing position set, a screen that reports no position, even once closed, fails with screen-not-calibrated : calibrate it, or clear the viewing position."
 },
 {
  "title": "Display mode controller",
  "section": "Manual changes",
  "description": "An unsolicited physical change after the display is ready latches manual ownership. The node observes and repo",
  "url": "node-display-mode-controller.html#manual",
  "text": "An unsolicited physical change after the display is ready latches manual ownership. The node observes and reports it without corrective commands; a newer activity intent resumes automation."
 },
 {
  "title": "Display mode controller",
  "section": "Status",
  "description": "The node status shows the controller’s phase and a short text: grey ring while discovering, grey dot when idle",
  "url": "node-display-mode-controller.html#status",
  "text": "The node status shows the controller’s phase and a short text: grey ring while discovering, grey dot when idle, blue dot while transitioning, green dot when ready, yellow ring for a manual override, red ring when failed (with the mode and failure reason). An invalid configuration is shown on the status too."
 },
 {
  "title": "Display mode controller",
  "section": "MQTT and Home Assistant",
  "description": "This node publishes nothing over MQTT itself. Display state reaches MQTT and Home Assistant through the theatr",
  "url": "node-display-mode-controller.html#publishing",
  "text": "This node publishes nothing over MQTT itself. Display state reaches MQTT and Home Assistant through the theatre activity: see Home theatre and Home Assistant ."
 },
 {
  "title": "AVR controller",
  "description": "Message shapes, output ports and settings for a Denon receiver. Power, main zone, source and bounded volume in dB, each confirmed from the receiver’s own reports.",
  "url": "node-avr-controller.html",
  "text": "Message shapes, output ports and settings for a Denon receiver. Power, main zone, source and bounded volume in dB, each confirmed from the receiver’s own reports."
 },
 {
  "title": "AVR controller",
  "section": "One receiver. One command owner.",
  "description": "Owns explicit power, main-zone, source and bounded volume commands for a Denon AVR. In the palette it is recei",
  "url": "node-avr-controller.html#summary",
  "text": "Owns explicit power, main-zone, source and bounded volume commands for a Denon AVR. In the palette it is receiver under home theatre ; on the canvas it shows its name, or “<area> AVR controller”. Looking for wiring? Follow Home theatre for wiring the receiver’s denon avr node and how a theatre activity drives it."
 },
 {
  "title": "AVR controller",
  "section": "Inputs",
  "description": "Requests and receiver reports arrive as msg.avr . A theatre activity controller sends msg.theatreCommand with ",
  "url": "node-avr-controller.html#inputs",
  "text": "Requests and receiver reports arrive as msg.avr . A theatre activity controller sends msg.theatreCommand with target: \"avr\" ; your flow routes it here as msg.avr . msg.avr shapes kind Other fields Use intent requestId, generation, power, source power: \"on\" with a source name from Sources ; omit source to keep the current input. power: \"standby\" stops the receiver. volume requestId, mode, valueDb mode: \"absolute\" sets the volume; \"relative\" changes it by a positive or negative amount. observed power , mainZone , source or volumeDb A reading from the receiver’s denon avr node, wired back into this one. A reading with none of these fields, such as a Denon protocol line from a TCP node, isn’t read: the node warns once per deploy and shows receiver reading not recognised . startup None After a deploy: discard stale observations and query the receiver. A volume request still pending fails with reason restart . refresh None Re-read the receiver without disturbing work in flight. With no request ( requestId null, generation 0: the activity controller’s probe after a start with nothing saved) and none of its own, it queries the receiver, then answers on output 2 with msg.theatre = {kind: \"target_observation\", target, observedAt, values} , where values is {power, source, mainZone} (its input only once it is on), and commands nothing. msg.status from a Status node Any Not acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. Activity request · msg.avr { kind: \"intent\", requestId: \"example-avr-1\", generation: 1, power: \"on\", source: \"shield\" } With publishing on, it takes a volume on home/<area>/receiver/volume/set , read through its Broker (see below)."
 },
 {
  "title": "AVR controller",
  "section": "Outputs",
  "description": "Two output ports Port Message Connect to 1 · Receiver commands msg.avr_command = {operation: \"query\" | \"power\"",
  "url": "node-avr-controller.html#outputs",
  "text": "Two output ports Port Message Connect to 1 · Receiver commands msg.avr_command = {operation: \"query\" | \"power\" | \"main_zone\" | \"source\" | \"volume\", …} , the receiver contract. A denon avr node, whose output goes back into this node. 2 · State and results State plus ready, failed, rejected, superseded and volume results; while it has a request, msg.theatre = {kind: \"target_state\", target: \"avr\", requestId, generation, status, observedAt, details} . Straight back to the theatre activity controller’s input, or a debug node. A ready state is stamped with the oldest receiver reading the request relies on, and a refresh is answered once the receiver reports again. A new request the receiver already satisfies is answered ready at once, from those readings; if one of them has never been taken, the receiver is read first."
 },
 {
  "title": "AVR controller",
  "section": "Volume in dB",
  "description": "Volume is in dB: requests ( valueDb ), bounds, results, published state and the Home Assistant number. The den",
  "url": "node-avr-controller.html#volume",
  "text": "Volume is in dB: requests ( valueDb ), bounds, results, published state and the Home Assistant number. The denon avr node converts for the receiver, whose own 0-98 scale has 80 at 0 dB, so 0-98 maps to −80 to +18 dB, in half steps. A numeric string counts as a number. Requests are clamped to Minimum volume (dB) and Maximum volume (dB) . Bounds must be half-step values between −80 and 18 dB, with the minimum below the maximum. Relative requests resolve from a fresh observed volume, and rapid ones accumulate against the pending target. A request completes on a fresh volume reading from the receiver; ownership is then released, so a later physical or external change becomes the new baseline instead of being corrected. A request without a valueDb number, such as one with value in the receiver’s own 0-98, is answered volume_rejected with reason invalid-volume-value . Any refused volume request is warned in the log once per deploy, with its reason. A theatre activity owns power and source, not volume: a volume request waits while power or source is switching, and is rejected with receiver-not-ready while the receiver is off. Volume results on output 2 kind Fields Meaning volume_ready area, requestId, volume, bounded Confirmed by a fresh reading. volume_rejected area, requestId, reason Not sent, for example receiver-not-ready , invalid-volume-value or another invalid request. volume_failed area, requestId, reason, operation, attempts attempts-exhausted , or restart (operation and attempts are null ). volume_manual_override area, requestId, reason, observed, target The receiver moved elsewhere while the request was in flight. volume_external area, previous, observed A change made outside any request. The contract example volume-ownership.mjs shows relative requests accumulating and ownership released after confirmation."
 },
 {
  "title": "AVR controller",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-avr-controller.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label; a new palette node starts unnamed. Area area · string Empty Required, with a letter or digit, when publishing; topics and IDs are made from it. Sources sources · JSON [\"shield\",\"playstation\"] Neutral: the source names, as an array (or an object, by its keys); their codes are the denon avr node’s Sources . Retry milliseconds retryMs · number 2000 Wait before a command is retried; at least 250. Maximum attempts maxAttempts · number 3 Attempts in all before a request fails; at least 1. Minimum volume (dB) minVolumeDb · number -80 Lower volume bound, in half steps. Maximum volume (dB) maxVolumeDb · number -20 Upper volume bound, in half steps. Publish homeAssistant · enum off : Don’t publish Don’t publish ( off ); MQTT state ( state ): the receiver’s power, source, volume and availability, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and power and source sensors and a volume number announced to Home Assistant, which read that state. Not set reads as Don’t publish. A node with the older publishState or discovery switched on and no Publish is an invalid configuration: re-save this node , choosing Publish. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes and reads its set topic itself: it runs its startup each time the broker connects, reconnects included (its announcement, and whatever else its startup does), and announces everything again each time Home Assistant comes back. Needed to publish: set to publish without one, it keeps running its job but publishes nothing and reads no set topics, warning once per deploy and showing not publishing: choose a Broker ; with Don’t publish it talks no MQTT. Opening and saving the node offers the first broker in your flows. Discovery prefix discoveryPrefix · string homeassistant Home Assistant’s discovery topic prefix; no + or # . A flow with volume bounds only in the receiver’s 0-98 ( minVolume , maxVolume ) and no dB bounds is an invalid configuration naming the dB setting to set. New nodes use node-based Home Assistant identifiers ( idScheme = \"node\" ), an internal marker set when the node is added from the palette, not an editor setting."
 },
 {
  "title": "AVR controller",
  "section": "Optional MQTT and Home Assistant",
  "description": "Off unless switched on, and then named after the Area . It publishes through its Broker , which publishing nee",
  "url": "node-avr-controller.html#publishing",
  "text": "Off unless switched on, and then named after the Area . It publishes through its Broker , which publishing needs. The node announces itself each time its Broker connects, and again at kind: \"startup\" . Published state and incoming requests Topic Direction Payload home/<area>/receiver/power/state Published · retained ON or OFF . …/source/state Published · retained The source name. …/volume/state Published · retained The last volume read from the receiver, in dB. …/availability Published · retained online or offline . …/volume/set Read by the node A volume in dB from the Home Assistant number. With discovery on, Home Assistant gets a power binary sensor, a source sensor and a volume number in dB between the two bounds, in 0.5 dB steps. It reads …/volume/set itself, through its Broker. Sets arriving within 0.3 seconds of each other are settled to the last, which becomes an ordinary absolute volume request, bounded and confirmed like any other and never sent to the receiver directly. See Home Assistant ."
 },
 {
  "title": "AVR controller",
  "section": "Status",
  "description": "The node status shows the controller’s phase and a short text: grey ring while discovering, grey dot when idle",
  "url": "node-avr-controller.html#status",
  "text": "The node status shows the controller’s phase and a short text: grey ring while discovering, grey dot when idle, blue dot while transitioning, green dot when ready, yellow ring for a manual override, red ring when failed. A manual override is a change made at the receiver after the request was ready; nothing is sent to undo it, and it ends with the next request or when the receiver is back as the request wanted, which is ready again. An invalid configuration, such as 0-98 bounds without dB bounds, is shown on the status too."
 },
 {
  "title": "AVR controller",
  "section": "By wire",
  "description": "Send it msg.avr = {kind: \"volume\", requestId, mode: \"absolute\", valueDb} : a flow’s input is the package’s own",
  "url": "node-avr-controller.html#by-wire",
  "text": "Send it msg.avr = {kind: \"volume\", requestId, mode: \"absolute\", valueDb} : a flow’s input is the package’s own messages, and its MQTT topics are its Broker’s. A set topic sent by wire (as from an MQTT in node) isn’t acted on: the node warns once per deploy, naming the message to send, and shows topic by wire not used on its status. Its Broker reads the topic itself; remove the MQTT in node. A Status node’s message isn’t acted on either, as the node runs its startup as its Broker connects: it warns once per deploy and shows Status node not used . Remove the Status node."
 },
 {
  "title": "Source capability controller",
  "description": "Message shapes, output ports and settings for the node that decides when a playback source is really ready. An input selection alone never counts as success.",
  "url": "node-source-capability-controller.html",
  "text": "Message shapes, output ports and settings for the node that decides when a playback source is really ready. An input selection alone never counts as success."
 },
 {
  "title": "Source capability controller",
  "section": "Ready means evidence.",
  "description": "Coordinates configured playback sources, such as a streamer or a games console, from what each one can do: whe",
  "url": "node-source-capability-controller.html#summary",
  "text": "Coordinates configured playback sources, such as a streamer or a games console, from what each one can do: whether it can be switched on or off by command, only by a person, or not at all, and which evidence proves it ready. It holds no source names, entity IDs or transport logic; a separate adapter in your flow talks to the device. In the palette it is source under home theatre ; on the canvas it shows its name, or source capability controller when unnamed. Looking for wiring? Follow Home theatre , where the theatre activity controller sends this node its source commands."
 },
 {
  "title": "Source capability controller",
  "section": "Inputs",
  "description": "Every input is msg.sourceCapability with a kind . A source ID is lowercase, starting with a letter, and must b",
  "url": "node-source-capability-controller.html#inputs",
  "text": "Every input is msg.sourceCapability with a kind . A source ID is lowercase, starting with a letter, and must be configured in Source capabilities . msg.sourceCapability kinds kind Other fields Use intent requestId, generation, sourceId, action Request activate or deactivate . sourceId may be null only for a deactivate, which is then reported unavailable ( unknown-active-source ). observed generation, sourceId, status, observedAt , optional application, playback The adapter’s reading. status : active , inactive , available , unavailable or unknown . playback : playing , paused , idle , buffering , stopped or unknown . command_result generation, sourceId, ok , optional reason The adapter’s result for a command. ok: true starts confirmation; it is not confirmation. refresh optional requestId, generation, sourceId, action From the theatre activity controller: re-read the source, or adopt the activity’s wanted values after a start with nothing saved. With no request ( requestId null, generation 0: the activity controller’s probe after a start with nothing saved) and none of its own, it observes every source that can be read (sending observe with requestId null and generation 0; an observation with any generation answers it), then answers on output 2 with msg.theatre = {kind: \"target_observation\", target, observedAt, values} , where values is {action: \"activate\", sourceId} for the one active source, {action: \"deactivate\"} when all are inactive, or {} , and commands nothing. startup None Re-observe the request in hand with a deadline; the activation itself is never replayed. tick generation Sent by the node itself on its timer. The theatre activity controller’s source command (moved from msg.theatreCommand ) already has this shape; its extra target and readiness fields are not used here. Adapter observation · msg.sourceCapability { kind: \"observed\", generation: 1, sourceId: \"streamer\", status: \"active\", observedAt: \"2026-01-01T12:00:00.200Z\", application: \"player.example\", playback: \"paused\" }"
 },
 {
  "title": "Source capability controller",
  "section": "Outputs",
  "description": "The port order is fixed. Two output ports Port Message Connect to 1 · Semantic source commands msg.sourceComma",
  "url": "node-source-capability-controller.html#outputs",
  "text": "The port order is fixed. Two output ports Port Message Connect to 1 · Semantic source commands msg.sourceCommand = {sourceId, operation, requestId, generation, attempt} ; operation is activate , deactivate or observe . Your source adapter, which carries out the operation and answers with command_result and observed messages. 2 · Theatre target state msg.theatre = {kind: \"target_state\", target: \"source\", requestId, generation, status, observedAt, details, sourceId, action} , with classification and failure when set. The theatre activity controller’s input. details holds observedStatus , readiness (each evidence layer: required, available, active, application, playback, satisfied ), recovery and metrics ( attempts, retries, fallbackUsed )."
 },
 {
  "title": "Source capability controller",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact d",
  "url": "node-source-capability-controller.html#settings",
  "text": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Area area · string Empty Optional label; empty means no area. Source capabilities sources · JSON object {} Source ID to its capabilities. Required: an empty object is an invalid configuration. Poll milliseconds pollMs · number 2000 How often to send observe while confirming; at least 250. Confirmation timeout confirmationTimeoutMs · number 15000 How long one attempt may take to confirm; at least 1000. Maximum attempts maxAttempts · number 2 Attempts before failing; at least 1."
 },
 {
  "title": "Source capability controller",
  "section": "Source capabilities",
  "description": "Each source has activation , deactivation and confirmation , and may set fallback: true , which is reported as",
  "url": "node-source-capability-controller.html#capabilities",
  "text": "Each source has activation , deactivation and confirmation , and may set fallback: true , which is reported as fallbackUsed once a command is sent to it. Source capabilities · from the example flow {\"streamer\": {\"activation\": \"command\", \"deactivation\": \"command\", \"confirmation\": \"active\"}} command : the node sends the operation on output 1. external : someone else switches it; the node only observes and waits ( waiting_for_source ). unavailable : it can’t be done; the request is reported unavailable ( unobservable-source or unsupported-deactivation ). Confirmation evidence confirmation Ready when the observation shows available status available or active active status active application status active and an application playing status active and playback playing unavailable Never; the source can’t be confirmed A deactivate is confirmed by status inactive . An unavailable observation reports the source unavailable ( adapter-unavailable )."
 },
 {
  "title": "Source capability controller",
  "section": "Retries, failure and manual changes",
  "description": "A failed command_result or a confirmation timeout retries the command until Maximum attempts , then fails with",
  "url": "node-source-capability-controller.html#behaviour",
  "text": "A failed command_result or a confirmation timeout retries the command until Maximum attempts , then fails with the adapter’s reason, command-failed or confirmation-timeout . A reading that stops matching after the source was ready is a person’s change: it is reported as manual_override and never corrected. A ready source is re-read on refresh without leaving ready."
 },
 {
  "title": "Source capability controller",
  "section": "Status",
  "description": "The node status reads <sourceId>: <phase> , with none when no source is in hand. Status appearance by phase Ph",
  "url": "node-source-capability-controller.html#status",
  "text": "The node status reads <sourceId>: <phase> , with none when no source is in hand. Status appearance by phase Phase Appearance idle Grey dot transitioning Blue dot confirming Blue ring waiting_for_source Yellow ring ready Green dot unavailable Yellow dot failed Red ring Any other, such as manual_override Grey ring"
 },
 {
  "title": "Backlighting controller",
  "description": "Message shapes, output ports and settings for TV backlight power. A command acknowledgement never counts as the backlight being on or off.",
  "url": "node-backlighting-controller.html",
  "text": "Message shapes, output ports and settings for TV backlight power. A command acknowledgement never counts as the backlight being on or off."
 },
 {
  "title": "Backlighting controller",
  "section": "On or off, confirmed by a reading.",
  "description": "Owns the power intent of a TV backlight (bias lighting behind the screen) with bounded command retries. It is ",
  "url": "node-backlighting-controller.html#summary",
  "text": "Owns the power intent of a TV backlight (bias lighting behind the screen) with bounded command retries. It is confirmed only when the device reports the wanted power. It drives the backlight as a light, through the light contract : any light node with its Target , such as a wled node or a zigbee2mqtt light strip, wired from output 1 and back. A backlight is the backlighting controller’s alone: don’t add it to a room’s Targets (a room that sees it says so). Its Target is required: without it the node is an invalid configuration. In the palette it is backlighting under home theatre ; on the canvas it shows its name, or TV backlighting when unnamed. Looking for wiring? Follow Home theatre , where the theatre activity controller sends this node its backlighting commands. Backlighting is a required target: an activity isn’t ready until it confirms."
 },
 {
  "title": "Backlighting controller",
  "section": "Inputs",
  "description": "Its requests are msg.backlighting with a kind . Driving a light, the light’s readings for its Target arrive as",
  "url": "node-backlighting-controller.html#inputs",
  "text": "Its requests are msg.backlighting with a kind . Driving a light, the light’s readings for its Target arrive as msg.light : an observed reading (with the id of the command it shows, whose generation it answers; without one, the request in hand) and a command_result ( ok , and a reason such as unavailable ) become the observed and command_result below. A reading for another light, or with nothing asked yet, is ignored and traced. A device’s reading as msg.backlighting ( observed or command_result ) isn’t a reading this node takes, so it isn’t read: the node warns once per deploy and shows backlighting readings not used: wire the light back . msg.backlighting kinds kind Other fields Use intent requestId, generation, power , optional requestedAt Request power on or off ; generation is a positive integer. observed generation, power, observedAt The light’s reported power, from its msg.light observed reading. A reading older than the request is ignored. command_result generation, ok , optional reason The light’s result, from its msg.light command_result . ok: true starts confirmation; it is not confirmation. refresh optional requestId, generation, power From the theatre activity controller: re-read a settled backlight, or adopt the activity’s wanted power after a start with nothing saved. With no request ( requestId null, generation 0: the activity controller’s probe after a start with nothing saved) and none of its own, it sends observe (with requestId null, generation 0 and no power; an observation with any generation answers it), then answers on output 2 with msg.theatre = {kind: \"target_observation\", target, observedAt, values} , where values is {power} , and commands nothing. startup None Re-read the device for the request in hand; never replays the command. tick generation Sent by the node itself on its timer. Intent · msg.backlighting { kind: \"intent\", requestId: \"example-backlighting-1\", generation: 1, power: \"on\" }"
 },
 {
  "title": "Backlighting controller",
  "section": "Outputs",
  "description": "The port order is fixed. Two output ports Port Message Connect to 1 · Light commands msg.light = {kind: \"comma",
  "url": "node-backlighting-controller.html#outputs",
  "text": "The port order is fixed. Two output ports Port Message Connect to 1 · Light commands msg.light = {kind: \"command\", target, state: \"ON\" | \"OFF\", source: \"backlighting\", id: \"backlighting:<generation>:<attempt>\"} , or {kind: \"observe\", target, refresh: true} , for its Target . The light’s node, its output wired back into this node. 2 · Theatre target state msg.theatre = {kind: \"target_state\", target: \"backlighting\", requestId, generation, status, observedAt, details} , with classification and failure when set. The theatre activity controller’s input. details holds the wanted power , the observedPower , recovery and metrics ( attempts, retries, fallbackUsed )."
 },
 {
  "title": "Backlighting controller",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact d",
  "url": "node-backlighting-controller.html#settings",
  "text": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Area area · string Empty Optional label; empty means no area. Poll ms pollMs · number 2000 How often to send observe while confirming. At least 250 . Confirm ms confirmationTimeoutMs · number 15000 How long one attempt may take to confirm. At least 1000 . Attempts maxAttempts · number 2 Power commands before failing. At least 1 . Target target · string Empty Required: the light’s id, its node’s Target . Without it the node is an invalid configuration."
 },
 {
  "title": "Backlighting controller",
  "section": "Retries, failure and manual changes",
  "description": "An intent sends the light an ON or OFF command, then polls with observe until the reported power matches. A fa",
  "url": "node-backlighting-controller.html#behaviour",
  "text": "An intent sends the light an ON or OFF command, then polls with observe until the reported power matches. A failed command_result or a confirmation timeout resends the command until Attempts , then fails with the light’s reason, command-failed or confirmation-timeout . A different power reported after the backlight was ready is a person’s change: it is reported as manual_override and never corrected until the next request. A ready backlight is re-read on refresh without leaving ready."
 },
 {
  "title": "Backlighting controller",
  "section": "Status",
  "description": "The node status reads <power>: <phase> , with none when no request is in hand. Status appearance by phase Phas",
  "url": "node-backlighting-controller.html#status",
  "text": "The node status reads <power>: <phase> , with none when no request is in hand. Status appearance by phase Phase Appearance idle Grey dot transitioning Blue dot confirming Blue ring ready Green dot failed Red ring Any other, such as manual_override Grey ring"
 },
 {
  "title": "Activity lighting controller",
  "description": "Message shapes, output ports and settings for the node that styles room lights for a theatre activity. It only touches lights that are already on and not set by a person.",
  "url": "node-activity-lighting-controller.html",
  "text": "Message shapes, output ports and settings for the node that styles room lights for a theatre activity. It only touches lights that are already on and not set by a person."
 },
 {
  "title": "Activity lighting controller",
  "section": "Atmosphere without taking over.",
  "description": "Applies a configured style, such as dim and warm for a film, to room lights that are already on and not manual",
  "url": "node-activity-lighting-controller.html#summary",
  "text": "Applies a configured style, such as dim and warm for a film, to room lights that are already on and not manually owned, and holds them in the room lighting controller while the activity runs. It never switches a light on and never talks to a light itself: it sends standard msg.lighting intents to a room lighting controller . Room-light failure only degrades an activity; it never makes one succeed or fail. In the palette it is activity lighting under home theatre ; on the canvas it shows its name, or activity lighting when unnamed. Looking for wiring? Follow Home theatre , where the theatre activity controller sends this node its lighting commands."
 },
 {
  "title": "Activity lighting controller",
  "section": "Inputs",
  "description": "Every input is msg.activityLighting with a kind . msg.activityLighting kinds kind Other fields Use intent requ",
  "url": "node-activity-lighting-controller.html#inputs",
  "text": "Every input is msg.activityLighting with a kind . msg.activityLighting kinds kind Other fields Use intent requestId, generation, profile , optional requestedAt Apply a configured profile; generation is a positive integer. observed generation, target, on, observedAt , optional manual, available, fields, showsLast One light’s state. Lights outside the profile and readings older than the request are ignored. available: false fails the profile ( lighting-unavailable ). command_result generation, ok , optional reason Result of an apply. ok: true is not confirmation. refresh optional requestId, generation, profile From the theatre activity controller: re-read the lights, or adopt the activity’s profile after a start with nothing saved. startup None Re-read the lights for the profile in hand, with a deadline. tick generation Sent by the node itself at the confirmation deadline. The theatre activity controller’s lighting command (moved from msg.theatreCommand ) carries profile from the activity’s lighting values, so it already has the intent shape. Its light readings come from the room lighting controller’s readings output (its second), which passes on each light’s reading (from the light’s adapter) with whether a person set it; wire that output here, as the Home theatre activity example does. A flow can also send observed events itself, one per light, with the generation of the request they answer, fields and showsLast ."
 },
 {
  "title": "Activity lighting controller",
  "section": "Outputs",
  "description": "The port order is fixed. Two output ports Port Message Connect to 1 · Room-lighting commands msg.activityLight",
  "url": "node-activity-lighting-controller.html#outputs",
  "text": "The port order is fixed. Two output ports Port Message Connect to 1 · Room-lighting commands msg.activityLightingCommand = {operation, requestId, generation, profile, attempt} , operation apply , observe or release . Each also carries msg.lighting : an apply or release its intent, an observe {kind: \"observe\", targets} , the profile’s lights, which the room asks for a fresh reading each (their readings come back on its readings output). The room lighting controller’s input. 2 · Theatre target state msg.theatre = {kind: \"target_state\", target: \"lighting\", requestId, generation, status, observedAt, details} , with classification and failure when set. The theatre activity controller’s input. details holds the profile , how many lights matched , how many were preserved (off, or a person’s before the request, so left alone), how many were expected , and metrics . Apply · msg.lighting on output 1 { kind: \"intent\", targets: [\"main\"], state: \"ON\", values: {brightnessPct: 25, colorTempKelvin: 2500}, source: \"activity\", owner: \"activity\", updateOnOnly: true, preserveManual: true }"
 },
 {
  "title": "Activity lighting controller",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact d",
  "url": "node-activity-lighting-controller.html#settings",
  "text": "Defaults below are from the editor definition. Timing values are in milliseconds . Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Area area · string Empty Optional label; empty means no area. Profiles JSON profiles · JSON object {} Profile name to {targets, values} . Required: an empty object is an invalid configuration. Owner owner · string activity The owner its lights are held under in the room lighting controller. Give each activity lighting node that feeds the same room controller its own owner. Confirm ms confirmationTimeoutMs · number 15000 How long one apply may take to confirm; at least 1000. Attempts maxAttempts · number 2 Applies before failing; at least 1."
 },
 {
  "title": "Activity lighting controller",
  "section": "Profiles",
  "description": "Profile and light names are lowercase, starting with a letter. targets lists the room’s light names, without d",
  "url": "node-activity-lighting-controller.html#profiles",
  "text": "Profile and light names are lowercase, starting with a letter. targets lists the room’s light names, without duplicates; values is in the package’s own units. Profiles JSON · from the example flow { \"off\": {\"targets\": [], \"values\": {}}, \"tv\": {\"targets\": [\"main\"], \"values\": {\"brightnessPct\": 25, \"colorTempKelvin\": 2500}} } brightnessPct runs from 0 (the dimmest the light goes, not off) to 100. colorTempKelvin must be above 0. A value the light contract doesn’t name, such as Zigbee2MQTT’s own brightness or color_temp , goes to the room, which leaves it out with a warning. A profile with no targets, such as off , is ready at once."
 },
 {
  "title": "Activity lighting controller",
  "section": "How lights are judged and released",
  "description": "Each light is judged by what it reports, through its adapter. A light that is off, or a person’s before this r",
  "url": "node-activity-lighting-controller.html#behaviour",
  "text": "Each light is judged by what it reports, through its adapter. A light that is off, or a person’s before this request, is preserved, not styled. A light this request held that a person then changes (the room makes it manual) is a manual override: the node reports manual_override , as the display, receiver and backlight do, and as lighting is optional the theatre is degraded, not failed. The next request takes that light back. A light that has reported none of the profile’s fields since the node started, such as one that only switches on and off, is confirmed by being on; the node warns once per deploy that the values may not apply. Mark such a light onOffOnly on the room so the room won’t send them. Once a light has reported one of the fields, it is held to the profile’s values. A failed command_result or a confirmation timeout re-applies until Attempts , then fails with the reason, command-failed or confirmation-timeout . A light with no reading at all by the confirmation timeout, such as a Zigbee2MQTT group whose state Zigbee2MQTT doesn’t retain after a restart, is unobserved : it isn’t re-applied and fails nothing. The profile is ready without it, the node’s status counts it ( tv: ready · 1 unobserved ), and its report to the theatre carries details.unobserved , so the theatre shows lighting as degraded with reason unobserved while the activity stays ready. The light’s first reading clears it and is judged like any other. The timeout runs after a restart and after a refresh too, so the profile never waits on such a light indefinitely. When a new profile no longer includes a light, including a switch to an off profile with no targets, it sends msg.lighting = {kind: \"release\", owner, targets, source: \"activity\"} for those lights, and the room controller gives each back what it was before the activity took it: one the room was running is restyled, one a person had set gets their values back (see owners stack ). When the lights it last held aren’t known, the release has no targets : {kind: \"release\", owner, source: \"activity\"} releases every light held under its owner."
 },
 {
  "title": "Activity lighting controller",
  "section": "Status",
  "description": "The node status reads <profile>: <phase> , with none when no profile is in hand. Status appearance by phase Ph",
  "url": "node-activity-lighting-controller.html#status",
  "text": "The node status reads <profile>: <phase> , with none when no profile is in hand. Status appearance by phase Phase Appearance idle Grey dot transitioning Blue dot confirming Blue ring ready Green dot failed Yellow ring: an optional target, so the activity is only degraded Any other, such as manual_override Grey ring"
 },
 {
  "title": "Device health policy",
  "description": "What it raises and clears, its alert messages and settings: Zigbee devices offline or low on battery, from the network health node's readings.",
  "url": "node-device-health-policy.html",
  "text": "What it raises and clears, its alert messages and settings: Zigbee devices offline or low on battery, from the network health node's readings."
 },
 {
  "title": "Device health policy",
  "section": "Know when a device has gone quiet.",
  "description": "Raises an alert when a Zigbee device goes offline or its battery runs low, and clears it when that’s put right",
  "url": "node-device-health-policy.html#summary",
  "text": "Raises an alert when a Zigbee device goes offline or its battery runs low, and clears it when that’s put right, from a zigbee2mqtt network health node’s readings. Its alerts are plain msg.alert messages: wire them to whatever tells you. In the palette it is device health policy under home alerts ."
 },
 {
  "title": "Device health policy",
  "section": "What it raises",
  "description": "Offline , id zigbee:<IEEE address>/offline , as Zigbee2MQTT says a device is offline. Zigbee2MQTT does that af",
  "url": "node-device-health-policy.html#raises",
  "text": "Offline , id zigbee:<IEEE address>/offline , as Zigbee2MQTT says a device is offline. Zigbee2MQTT does that after its own timeout: by default 10 minutes for mains devices and 25 hours for battery ones. Cleared as the device comes back online. A device that keeps dropping out is raised and cleared each time. Battery low , id zigbee:<IEEE address>/battery , below 15%, or when a device reports only that its battery is low. Cleared at 20% or more, so a reading that wobbles around 15% doesn’t raise it again and again. A battery not reported since a restart (Zigbee2MQTT doesn’t retain it) keeps its alert. What’s already wrong when it first hears of a device is raised once, each on its own. Restarts : what it has raised is kept in its context, so a restart doesn’t raise it again. That needs a context store ; without one a restart forgets, and what’s still wrong is raised once more. Renames : alerts are keyed on the IEEE address, so renaming a device in Zigbee2MQTT only changes its title, sent again as raised with the same id. A device removed from Zigbee2MQTT, or no longer in its Devices , has its alerts cleared."
 },
 {
  "title": "Device health policy",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect Device health msg.health , from a zigbee2mqtt network health node Raises o",
  "url": "node-device-health-policy.html#inputs",
  "text": "Input messages Message Shape Effect Device health msg.health , from a zigbee2mqtt network health node Raises or clears that device’s alerts. Anything else Any Not used: its status says input not understood , with a warning once per deploy."
 },
 {
  "title": "Device health policy",
  "section": "Outputs",
  "description": "One output port Port Message 1 msg.alert = {kind, id, severity, title, message, area, since, source} : kind is",
  "url": "node-device-health-policy.html#outputs",
  "text": "One output port Port Message 1 msg.alert = {kind, id, severity, title, message, area, since, source} : kind is raised or cleared ; title such as hall/contact offline , from the device’s current friendly name; message plain text under 255 characters; area its Area or null ; since when it was raised (ISO); source device-health . msg.topic is the id and msg.payload the kind."
 },
 {
  "title": "Device health policy",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-device-health-policy.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Area area · string Empty Optional: a label carried on its alerts. Empty: null . Severity severity · enum warning Its alerts’ severity: info , warning or urgent . Devices filter · enum all Which devices it judges: all , only the listed ones ( include ), or all but those ( exclude ). Device list devices · string Empty With include or exclude, required: friendly names or IEEE addresses, one per line, * matching anything ( garden/* )."
 },
 {
  "title": "Device health policy",
  "section": "Status",
  "description": "What’s active: 2 offline · 1 battery low (yellow), or no alerts (green).",
  "url": "node-device-health-policy.html#status",
  "text": "What’s active: 2 offline · 1 battery low (yellow), or no alerts (green)."
 },
 {
  "title": "Alert hub",
  "description": "What it takes, when it tells, its outputs and settings: one place for every alert, deduplicated, held through flapping, repeated until acknowledged, quiet at night.",
  "url": "node-alert-hub.html",
  "text": "What it takes, when it tells, its outputs and settings: one place for every alert, deduplicated, held through flapping, repeated until acknowledged, quiet at night."
 },
 {
  "title": "Alert hub",
  "section": "Told once, at the right time.",
  "description": "Every alert goes through one hub: policies such as the device health policy , and your own flows, send it msg.",
  "url": "node-alert-hub.html#summary",
  "text": "Every alert goes through one hub: policies such as the device health policy , and your own flows, send it msg.alert , and its first output goes to whatever tells you: a phone notification, a speaker, an email. It decides when to tell, so a flapping device doesn’t buzz your phone all evening and a low battery doesn’t wake you, and keeps the list of what’s active. In the palette it is alert hub under home alerts ."
 },
 {
  "title": "Alert hub",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect Raised msg.alert = {kind: \"raised\", id, severity, title, message, area, si",
  "url": "node-alert-hub.html#inputs",
  "text": "Input messages Message Shape Effect Raised msg.alert = {kind: \"raised\", id, severity, title, message, area, since, source} A new id is told. An id already active only has its words updated, untold. severity : info , warning (the default) or urgent . Cleared {kind: \"cleared\", id} Told once it has stayed cleared for the Flap hold ; a raise within the hold carries on silently. Acknowledge {kind: \"acknowledge\", id} or {kind: \"acknowledge\", all: true} Stops its repeats. It stays active until it clears. An empty message on its set topic is said the same way ( empty acknowledge ). An id that isn’t active acknowledges nothing, and is said: its status notes acknowledge: no active alert <id> , with a warning once per deploy. Anything else Any Not used: its status says input not understood , with a warning once per deploy."
 },
 {
  "title": "Alert hub",
  "section": "When it tells",
  "description": "Raised : at once, then again every so often until acknowledged, at most so many times after the first: by defa",
  "url": "node-alert-hub.html#timing",
  "text": "Raised : at once, then again every so often until acknowledged, at most so many times after the first: by default urgent hourly, 3 times; warning daily, twice; info never. Flapping : a clear waits out the flap hold (10 minutes by default) before it’s told; a raise within it is the same alert carrying on. A device dropping out every 5 minutes for an hour is told once, and its clear once at the end. Quiet hours : from a house schedule ’s bed time to its wake time, in local time, so clock changes don’t move them; a bed or wake time that isn’t a real clock time (00:00 to 23:59) makes no quiet hours. Warnings and info wait, repeats too; urgent goes through. At wake time: one summary of what’s still active, with a count of what was raised and cleared overnight, which isn’t told on its own. The summary counts as telling: repeats start again from it. Deploys and restarts tell nothing: the list goes out again, and a repeat that came due meanwhile waits a full interval. The one exception: if it was down at wake time with alerts held overnight, it sends the summary it missed as it starts, so a held alert is never lost. It keeps its alerts in its context, which a restart keeps only with a context store ."
 },
 {
  "title": "Alert hub",
  "section": "Outputs",
  "description": "Two output ports Port Message 1 Notifications. msg.payload : a ready-made text for any notifier, such as hall/",
  "url": "node-alert-hub.html#outputs",
  "text": "Two output ports Port Message 1 Notifications. msg.payload : a ready-made text for any notifier, such as hall/contact offline: hall/contact is offline… ; msg.topic : the alert’s id, or summary ; msg.alert = {kind: \"notify\", reason, id, severity, title, message, area, since} , reason being raised , repeat , cleared or summary (with alerts , what’s active). 2 The active list, on every change and as the flows start: msg.payload an array of {id, severity, title, message, area, since, acknowledged} , oldest first; msg.topic alerts ."
 },
 {
  "title": "Alert hub",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-alert-hub.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Quiet hours houseSchedule · home-house-schedule None A house schedule: quiet from its bed time to its wake time. None: no quiet hours. One set but not running is an invalid configuration. Flap hold flapMinutes · number 10 Minutes a clear waits before it’s told, 0 to 1440. Urgent every urgentEveryMinutes · number 60 Minutes between repeats of an urgent alert; 0: never. Urgent times urgentRepeats · number 3 At most this many repeats after the first. Warning every warningEveryMinutes · number 1440 As for urgent. Warning times warningRepeats · number 2 As for urgent. Info every infoEveryMinutes · number 0 As for urgent. Info times infoRepeats · number 0 As for urgent. Publish homeAssistant · enum off Don’t publish ( off ), MQTT state ( state ), or MQTT state and Home Assistant discovery ( discovery ), below. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes and reads Acknowledge all. Needed to publish. Area area · string Empty Its name in topics, home/<area>/alerts/… , such as house . Needed to publish; no default. Discovery prefix discoveryPrefix · string homeassistant Home Assistant’s discovery topic prefix. Must not be empty or contain + or # . New nodes use node-based Home Assistant identifiers ( idScheme = \"node\" ), set when a node is added from the palette; it is not an editor setting."
 },
 {
  "title": "Alert hub",
  "section": "Home Assistant",
  "description": "With Publish set and a Broker , retained under home/<area>/alerts/ : Published state and incoming requests Top",
  "url": "node-alert-hub.html#home-assistant",
  "text": "With Publish set and a Broker , retained under home/<area>/alerts/ : Published state and incoming requests Topic suffix Direction Payload /active/state Published · retained How many alerts are active. /active/attributes Published · retained {alerts: [{id, severity, title, message, area, since, acknowledged}]} , oldest first. /last/state Published · retained The last notification’s text, up to 255 characters; none before the first. /last/attributes Published · retained {id, severity, reason, at} . /availability Published · retained online or offline . /acknowledge/set Read by the node all acknowledges every alert; any other text, the alert with that id. Not retained. With discovery, Home Assistant gets three fixed entities on the hub’s device: Active alerts and Last alert sensors, and an Acknowledge all button. Alerts coming and going never add or remove entities, so history and dashboards stay whole; a phone automation can follow Last alert: trigger on its state with no from or to, so a repeat with the same text (which changes only its attributes) fires it too. They’re announced again as its Broker connects and as Home Assistant comes back, from its context, which tells nobody anything. Deleting the hub clears them; a redeploy doesn’t."
 },
 {
  "title": "Alert hub",
  "section": "Status",
  "description": "2 active · 1 acknowledged (yellow), or no alerts (green), with · quiet hours while they last.",
  "url": "node-alert-hub.html#status",
  "text": "2 active · 1 acknowledged (yellow), or no alerts (green), with · quiet hours while they last."
 },
 {
  "title": "Open too long",
  "description": "What it raises and clears, its input and settings: an alert when a door or window stays open too long, or is open at bedtime.",
  "url": "node-open-too-long.html",
  "text": "What it raises and clears, its input and settings: an alert when a door or window stays open too long, or is open at bedtime."
 },
 {
  "title": "Open too long",
  "section": "The fridge door, the garage, the window at bedtime.",
  "description": "Raises an alert when something stays open too long, and clears it when it closes: a fridge door after 10 minut",
  "url": "node-open-too-long.html#summary",
  "text": "Raises an alert when something stays open too long, and clears it when it closes: a fridge door after 10 minutes, a garage door after 15, a window open at bedtime. One node per contact; wire its output to an alert hub . In the palette it is open too long under home alerts ."
 },
 {
  "title": "Open too long",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect The contact msg.payload : \"open\" , \"closed\" or \"unavailable\" , or true for",
  "url": "node-open-too-long.html#inputs",
  "text": "Input messages Message Shape Effect The contact msg.payload : \"open\" , \"closed\" or \"unavailable\" , or true for open and false for closed Starts, stops or pauses its clock. Not Zigbee2MQTT’s own contact field, whose true means closed. Anything else Any Not used: its status says contact not understood , with a warning once per deploy."
 },
 {
  "title": "Open too long",
  "section": "What it raises",
  "description": "Open too long : open for its Open for minutes, raised once, titled from its Name ( Fridge door open ). Closed:",
  "url": "node-open-too-long.html#raises",
  "text": "Open too long : open for its Open for minutes, raised once, titled from its Name ( Fridge door open ). Closed: cleared. At bedtime : with it on, open from its Check minutes before its house schedule’s bed time (15 by default) until its wake time, in local time, raises at once: early enough for an alert hub to tell it before its quiet hours begin at bed time, when it would hold it until morning. Unavailable isn’t open: it raises nothing and its clock stops; an alert already raised stays until the contact reads closed. Restarts : when the contact opened, and whether it raised, are kept in its context, so a restart neither forgets an open door nor raises it again. That needs a context store . Its alert’s id is open-too-long:<node id> , so renaming the node or the contact keeps it."
 },
 {
  "title": "Open too long",
  "section": "Outputs",
  "description": "One output port Port Message 1 msg.alert = {kind, id, severity, title, message, area, since, source} : kind ra",
  "url": "node-open-too-long.html#outputs",
  "text": "One output port Port Message 1 msg.alert = {kind, id, severity, title, message, area, since, source} : kind raised or cleared ; message such as Fridge door has been open for 10 minutes ; source open-too-long . msg.topic is the id and msg.payload the kind."
 },
 {
  "title": "Open too long",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-open-too-long.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Required: what’s open, such as Fridge door . It titles the alert. Area area · string Empty Optional: a label carried on its alert. Open for minutes · number 10 Minutes open before it raises, more than 0, up to a week. Severity severity · enum warning info , warning or urgent . At bedtime atBedtime · boolean false Open during bed to wake raises at once. Check beforeBedtime · number 15 With At bedtime: minutes before bed time it checks, 0 to 720. Schedule houseSchedule · home-house-schedule None The house schedule whose bed and wake times At bedtime uses; required with it."
 },
 {
  "title": "Open too long",
  "section": "Status",
  "description": "closed or open · alert in 7 min (green), open: alert raised (yellow), contact unavailable or waiting for the c",
  "url": "node-open-too-long.html#status",
  "text": "closed or open · alert in 7 min (green), open: alert raised (yellow), contact unavailable or waiting for the contact (grey)."
 },
 {
  "title": "Appliance finished",
  "description": "How it judges a run, its input, alert and settings: an alert when the dishwasher or washing machine has finished, from its plug’s power.",
  "url": "node-appliance-finished.html",
  "text": "How it judges a run, its input, alert and settings: an alert when the dishwasher or washing machine has finished, from its plug’s power."
 },
 {
  "title": "Appliance finished",
  "section": "The dishwasher’s done.",
  "description": "Raises an alert when an appliance has finished, from its plug’s power: Dishwasher finished . Wire a zigbee2mqt",
  "url": "node-appliance-finished.html#summary",
  "text": "Raises an alert when an appliance has finished, from its plug’s power: Dishwasher finished . Wire a zigbee2mqtt power or shelly power node’s output into it, and its output to an alert hub . One node per appliance. In the palette it is appliance finished under home alerts ."
 },
 {
  "title": "Appliance finished",
  "section": "How it judges a run",
  "description": "Running : its power at or above the running watts for the running minutes, so a short blip on the same socket ",
  "url": "node-appliance-finished.html#run",
  "text": "Running : its power at or above the running watts for the running minutes, so a short blip on the same socket isn’t a run. Finished : then below the finished watts for the finished minutes. A dip shorter than that (a dishwasher drying, a washer soaking) is still the run: make the minutes longer than its longest pause. A dishwasher draws only a few watts through its drying, and a washer pauses to soak, so with the defaults (below 5 W for 5 minutes) finished may come as drying starts or mid-soak: for these, set the finished minutes to 20 or 30, or the finished watts just under what drying draws. Its alert ( info by default) clears when acknowledged, after Clear after minutes (0: never by itself), or as the next run starts. Timing : power nodes send only a change, so it judges time on its own minute timer from the last reading. Its state is kept in its context, so a run carries on across a restart; that needs a context store . Or its own state : for an appliance that reports it (through its maker’s integration), set Input to its reported state, below. Running, then finished, raises the same alert with the run time; idle just resets; the same clear rules apply, and the watts and minutes aren’t used."
 },
 {
  "title": "Appliance finished",
  "section": "Mapping a reported state",
  "description": "Pass on every state change, not only finished, so it sees the run start and can time it. Its words are neutral",
  "url": "node-appliance-finished.html#reported-state",
  "text": "Pass on every state change, not only finished, so it sees the run start and can time it. Its words are neutral: map the appliance’s own with a change node. A Home Assistant operation-state sensor, for example: A Home Assistant operation state, mapped Its state Send Run , DelayedStart running Pause running : a pause is still the run Finished finished Ready , Inactive , Off idle"
 },
 {
  "title": "Appliance finished",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect Power msg.power = {kind: \"observed\", watts} , from a power node With Input",
  "url": "node-appliance-finished.html#inputs",
  "text": "Input messages Message Shape Effect Power msg.power = {kind: \"observed\", watts} , from a power node With Input power: its run, as above. With Input state: not used, and said once per deploy. Reported state msg.payload : \"running\" , \"finished\" or \"idle\" (or {source: \"state\", payload} ), from your flow With Input state: its run, as above. With Input power: not used, and said once per deploy. Acknowledge msg.payload = \"acknowledge\" , or msg.alert = {kind: \"acknowledge\", id} with its id (or all: true ), as sent to the alert hub Clears its alert. Another alert’s acknowledge is left alone. Anything else Any Not used: its status says input not understood , with a warning once per deploy."
 },
 {
  "title": "Appliance finished",
  "section": "Outputs",
  "description": "One output port Port Message 1 msg.alert = {kind, id, severity, title, message, area, since, source} : id appl",
  "url": "node-appliance-finished.html#outputs",
  "text": "One output port Port Message 1 msg.alert = {kind, id, severity, title, message, area, since, source} : id appliance-finished:<node id> ; message such as Dishwasher has finished, after 95 minutes ; source appliance-finished . msg.topic is the id and msg.payload the kind."
 },
 {
  "title": "Appliance finished",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-appliance-finished.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Required: the appliance, such as Dishwasher . It titles the alert. Area area · string Empty Optional: a label carried on its alert. Input input · enum power What it follows: its power , from a power node, or its reported state . A node saved before has none, and follows its power. Running watts startWatts · number 10 At or above this, it may be running. Running minutes startMinutes · number 2 For this long, it is. Finished watts idleWatts · number 5 Below this, it may have finished; at most the running watts. Finished minutes idleMinutes · number 5 For this long, it has; longer than a mid-cycle dip. Clear after clearAfterMinutes · number 60 Minutes until its alert clears by itself; 0: never. Severity severity · enum info info , warning or urgent ."
 },
 {
  "title": "Appliance finished",
  "section": "Status",
  "description": "idle · 1 W (green), starting · 1800 W or running · 40 W (blue), finished · 0 W (yellow), or waiting for its po",
  "url": "node-appliance-finished.html#status",
  "text": "idle · 1 W (green), starting · 1800 W or running · 40 W (blue), finished · 0 W (yellow), or waiting for its power ; with Input state, running , idle , finished or waiting for its state ."
 },
 {
  "title": "Leak",
  "description": "What it raises and how it’s cleared, its input and settings: an urgent alert the moment a leak sensor reads wet, latched until a person clears it.",
  "url": "node-leak.html",
  "text": "What it raises and how it’s cleared, its input and settings: an urgent alert the moment a leak sensor reads wet, latched until a person clears it."
 },
 {
  "title": "Leak",
  "section": "Water where it shouldn’t be.",
  "description": "Raises an urgent alert the moment a leak sensor reads wet, and keeps it until the sensor reads dry and a perso",
  "url": "node-leak.html#summary",
  "text": "Raises an urgent alert the moment a leak sensor reads wet, and keeps it until the sensor reads dry and a person clears it: water left behind matters even after the sensor dries. Acknowledging it at the alert hub only stops its repeats. One node per sensor; wire a zigbee2mqtt sensor ’s output 3 into it, and its output to an alert hub. In the palette it is leak under home alerts ."
 },
 {
  "title": "Leak",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect The sensor msg.payload : \"wet\" , \"dry\" or \"unavailable\" , or true (wet) an",
  "url": "node-leak.html#inputs",
  "text": "Input messages Message Shape Effect The sensor msg.payload : \"wet\" , \"dry\" or \"unavailable\" , or true (wet) and false (dry) Wet raises its alert at once. Dry alone doesn’t clear it. Unavailable raises nothing and clears nothing. A person’s clear msg.payload = \"clear\" , from an inject node or a Home Assistant button Clears the alert if the sensor reads dry. Otherwise refused: its status says clear refused: still wet (or not read dry yet ), with a warning once per deploy. Anything else Any Not used: input not understood , with a warning once per deploy. The alert is kept in its context, so a restart keeps it latched; that needs a context store ."
 },
 {
  "title": "Leak",
  "section": "Outputs",
  "description": "One output port Port Message 1 msg.alert = {kind, id, severity, title, message, area, since, source} : id leak",
  "url": "node-leak.html#outputs",
  "text": "One output port Port Message 1 msg.alert = {kind, id, severity, title, message, area, since, source} : id leak:<node id> ; severity urgent by default, which the alert hub tells even in quiet hours; message Water detected: Under the sink is wet ; source leak . msg.topic is the id and msg.payload the kind."
 },
 {
  "title": "Leak",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-leak.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Required: where the sensor is, such as Under the sink . It titles the alert. Area area · string Empty Optional: a label carried on its alert. Severity severity · enum urgent info , warning or urgent ."
 },
 {
  "title": "Leak",
  "section": "Status",
  "description": "WET: alert raised (red), dry: clear the alert when it’s dealt with (yellow), dry (green), sensor unavailable ,",
  "url": "node-leak.html#status",
  "text": "WET: alert raised (red), dry: clear the alert when it’s dealt with (yellow), dry (green), sensor unavailable , or waiting for the sensor ."
 },
 {
  "title": "ntfy",
  "description": "Its settings, what it sends and what happens when a send fails: the alert hub’s notifications pushed to phones through ntfy.",
  "url": "node-ntfy.html",
  "text": "Its settings, what it sends and what happens when a send fails: the alert hub’s notifications pushed to phones through ntfy."
 },
 {
  "title": "ntfy",
  "section": "Alerts on your phone.",
  "description": "Pushes the alert hub ’s notifications to phones through ntfy , on ntfy.sh or your own server, with no Home Ass",
  "url": "node-ntfy.html#summary",
  "text": "Pushes the alert hub ’s notifications to phones through ntfy , on ntfy.sh or your own server, with no Home Assistant needed. Wire the hub’s first output into it, and subscribe to its topic in the ntfy app. In the palette it is ntfy under home alerts ."
 },
 {
  "title": "ntfy",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect A notification msg.alert with kind: \"notify\" , from the hub’s first output",
  "url": "node-ntfy.html#inputs",
  "text": "Input messages Message Shape Effect A notification msg.alert with kind: \"notify\" , from the hub’s first output Sent to ntfy. Anything else Any Not used: its status says input not understood , with a warning once per deploy."
 },
 {
  "title": "ntfy",
  "section": "What it sends",
  "description": "Each notification as ntfy’s JSON message, a POST to the server’s root: its title and message, a priority from ",
  "url": "node-ntfy.html#sends",
  "text": "Each notification as ntfy’s JSON message, a POST to the server’s root: its title and message, a priority from its severity, and a tag ntfy shows as an emoji. Severity to ntfy priority Notification Priority Tag urgent 5 (max: rings through Do Not Disturb on most phones) 🚨 rotating_light warning 4 (high) ⚠️ warning info 3 (default) ℹ️ information_source A clear 2 (low), titled Cleared: … ✅ white_check_mark"
 },
 {
  "title": "ntfy",
  "section": "When a send fails",
  "description": "Tried once more : a network error, a timeout, or ntfy busy or failing (429, 5xx) is retried once after 5 secon",
  "url": "node-ntfy.html#failures",
  "text": "Tried once more : a network error, a timeout, or ntfy busy or failing (429, 5xx) is retried once after 5 seconds, never more. Not retried : a refusal, such as a wrong token or topic (401, 403, 400), which would only fail again. Said : a failed send shows on its status ( send failed 21:04: http_401 ), with a warning once per deploy. Nothing fails silently."
 },
 {
  "title": "ntfy",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-ntfy.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Server url · string https://ntfy.sh ntfy’s address, http:// or https:// : ntfy.sh, or your own server’s. Topic topic · string Empty Required: the topic your phone subscribes to, 1 to 64 letters, digits, - or _ . On ntfy.sh anyone who knows its name can read it, so pick one nobody would guess, or use a reserved topic with a token. Token token · credential Empty Optional: an access token, sent as Authorization: Bearer . Kept in Node-RED’s credentials, not in your flows."
 },
 {
  "title": "ntfy",
  "section": "Status",
  "description": "ready · <topic> , sent 21:04 · <title> (green), send failed (timeout): retrying once (yellow), or send failed ",
  "url": "node-ntfy.html#status",
  "text": "ready · <topic> , sent 21:04 · <title> (green), send failed (timeout): retrying once (yellow), or send failed 21:04: <reason> (red)."
 },
 {
  "title": "House schedule node",
  "description": "Settings for the configuration node that holds one wake and bed time for many rooms. It has no wires: circadian lighting policies choose it as their Schedule.",
  "url": "node-house-schedule.html",
  "text": "Settings for the configuration node that holds one wake and bed time for many rooms. It has no wires: circadian lighting policies choose it as their Schedule."
 },
 {
  "title": "House schedule node",
  "section": "One wake time. One bed time. Many rooms.",
  "description": "A configuration node, like an MQTT broker: it never appears on the canvas and has no inputs or outputs. Choose",
  "url": "node-house-schedule.html#summary",
  "text": "A configuration node, like an MQTT broker: it never appears on the canvas and has no inputs or outputs. Choose it in a circadian lighting policy’s Schedule setting and that policy follows its wake and bed times, hearing of every change as it happens, without wires. In the configuration nodes list it shows its name, or “house schedule”. Those policies then have no wake and bed time entities of their own in Home Assistant. A policy that keeps its own times (for a child’s room, say) chooses none. Deleting the house schedule in the editor returns its policies to their own times. Looking for wiring? Follow Share a house schedule to set one up with several rooms."
 },
 {
  "title": "House schedule node",
  "section": "Where it is chosen",
  "description": "Circadian lighting policy : its Schedule setting. The policy follows this schedule’s times. House schedule MQT",
  "url": "node-house-schedule.html#used-by",
  "text": "Circadian lighting policy : its Schedule setting. The policy follows this schedule’s times. House schedule MQTT : its Schedule setting. It publishes this schedule’s times and changes them from messages or Home Assistant."
 },
 {
  "title": "House schedule node",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Times are HH:MM in the Node-RED host’s local time. Editor setti",
  "url": "node-house-schedule.html#settings",
  "text": "Defaults below are from the editor definition. Times are HH:MM in the Node-RED host’s local time. Editor settings and exact defaults Setting / property Default Meaning Name name · string house Labels the schedule and names its topics, home/<name>/schedule/... . Needs a letter or digit. Wake time wakeTime · string 07:00 The wake time, from 00:00 to 23:59 . Bed time bedTime · string 23:00 The bed time, from 00:00 to 23:59 ; must differ from the wake time."
 },
 {
  "title": "House schedule node",
  "section": "Changing the times",
  "description": "Times change at runtime from a message or from Home Assistant, through a house schedule MQTT node. A time chan",
  "url": "node-house-schedule.html#changing",
  "text": "Times change at runtime from a message or from Home Assistant, through a house schedule MQTT node. A time changed that way lasts until a deploy gives this schedule a different Wake time or Bed time , which then applies. The times in use are kept in the node’s context, so they survive a restart only with a context store configured (see Set up a file context store )."
 },
 {
  "title": "House schedule MQTT",
  "description": "Message shapes, output and settings for the node that publishes a house schedule’s times over MQTT and takes changes back. Optional: rooms follow the schedule without it.",
  "url": "node-house-schedule-mqtt.html",
  "text": "Message shapes, output and settings for the node that publishes a house schedule’s times over MQTT and takes changes back. Optional: rooms follow the schedule without it."
 },
 {
  "title": "House schedule MQTT",
  "section": "The schedule’s MQTT side.",
  "description": "Publishes a house schedule ’s wake and bed times as retained MQTT state and, with discovery, as Home Assistant",
  "url": "node-house-schedule-mqtt.html#summary",
  "text": "Publishes a house schedule ’s wake and bed times as retained MQTT state and, with discovery, as Home Assistant time entities, and changes the schedule from their set topics or from a message. In the palette it is house schedule mqtt under home house ; on the canvas it shows its name, or “house schedule MQTT”. Use one per schedule: two would share the same topics and entities, and deleting one clears them for both until the other next starts. Looking for wiring? Follow Share a house schedule for the full flow, and Use Home Assistant as the panel for the entities."
 },
 {
  "title": "House schedule MQTT",
  "section": "Inputs",
  "description": "It reads its set topics itself, through its Broker ; sent by wire, they aren’t acted on (see By wire ). Input ",
  "url": "node-house-schedule-mqtt.html#inputs",
  "text": "It reads its set topics itself, through its Broker ; sent by wire, they aren’t acted on (see By wire ). Input messages Message Shape Effect Time from Home Assistant msg.topic = home/<name>/schedule/wake-time/set or …/bed-time/set , msg.payload a time Sets that time. Retained messages are ignored; anything else that isn’t a time is said: a warning once per deploy and set not a time on its status. New times msg.lighting = {kind: \"schedule\", wakeTime, bedTime} , each HH:MM , either one alone Sets the schedule’s times. Startup msg.source = \"startup\" (or msg.lighting.kind = \"startup\" ) Announce again, as after the broker reconnects. msg.status from a Status node Any Not acted on: the node runs its startup as its Broker connects. It warns once per deploy and shows Status node not used on its status. Remove the Status node. A time changed this way lasts until a deploy gives the house schedule a different Wake time or Bed time . Every policy following the schedule hears of the change without wires."
 },
 {
  "title": "House schedule MQTT",
  "section": "Outputs",
  "description": "None. It publishes its retained times, availability and discovery through its Broker : at start, at every chan",
  "url": "node-house-schedule-mqtt.html#outputs",
  "text": "None. It publishes its retained times, availability and discovery through its Broker : at start, at every change to the schedule, and when it stops."
 },
 {
  "title": "House schedule MQTT",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-house-schedule-mqtt.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label; a new palette node starts unnamed. Schedule schedule · home-house-schedule None Required. The house schedule to publish; its name names the topics. Without one, or with a deleted one, the node shows invalid configuration and does nothing. Publish homeAssistant · enum MQTT state and Home Assistant discovery, for a new node MQTT state ( state ): the schedule’s wake and bed times and its availability, with its set topics, plain MQTT for any system to read; MQTT state and Home Assistant discovery ( discovery ): that, and wake and bed time entities announced to Home Assistant, which read that state. It always publishes its state, so there is no Don’t publish. With Publish not set, it reads its Home Assistant discovery setting ( discovery ): off is MQTT state, on is MQTT state and Home Assistant discovery, and neither set is MQTT state. Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes and reads its set topics itself: it runs its startup each time the broker connects, reconnects included (its announcement, and whatever else its startup does), and announces everything again each time Home Assistant comes back. It always publishes: without one, it keeps running its job but publishes nothing and reads no set topics, warning once per deploy and showing not publishing: choose a Broker . Opening and saving the node offers the first broker in your flows. Discovery prefix discoveryPrefix · string homeassistant Home Assistant discovery topic prefix. Must not be empty or contain + or # . New nodes use node-based Home Assistant identifiers ( idScheme = \"node\" ). That internal marker is set when a node is added from the palette; it is not an editor setting. This node has no older entities, so an unset idScheme also means node-based. Entities are named after the schedule, not this node, so a replacement node keeps them."
 },
 {
  "title": "House schedule MQTT",
  "section": "MQTT and Home Assistant",
  "description": "Publishing is what this node is for, so its state is always published. The base topic is home/<name>/schedule ",
  "url": "node-house-schedule-mqtt.html#publishing",
  "text": "Publishing is what this node is for, so its state is always published. The base topic is home/<name>/schedule , from the house schedule’s Name . Published state and incoming requests Topic suffix Direction Payload /wake-time/state Published · retained The wake time as HH:MM:SS . /bed-time/state Published · retained The bed time as HH:MM:SS . /availability Published · retained online or offline . /wake-time/set Read by the node A new wake time. Not retained. /bed-time/set Read by the node A new bed time. Not retained. With discovery on, Home Assistant gets two time entities, Wake time and Bed time, reading the state topics and commanding the set topics. They change the schedule, never a device."
 },
 {
  "title": "House schedule MQTT",
  "section": "Status",
  "description": "The node status shows the times in use, wake HH:MM · bed HH:MM (green), and updates at every change.",
  "url": "node-house-schedule-mqtt.html#status",
  "text": "The node status shows the times in use, wake HH:MM · bed HH:MM (green), and updates at every change."
 },
 {
  "title": "House schedule MQTT",
  "section": "By wire",
  "description": "Send it msg.lighting = {kind: \"schedule\", wakeTime, bedTime} : a flow’s input is the package’s own messages, a",
  "url": "node-house-schedule-mqtt.html#by-wire",
  "text": "Send it msg.lighting = {kind: \"schedule\", wakeTime, bedTime} : a flow’s input is the package’s own messages, and its MQTT topics are its Broker’s. A set topic sent by wire (as from an MQTT in node) isn’t acted on: the node warns once per deploy, naming the message to send, and shows topic by wire not used on its status. Its Broker reads the topic itself; remove the MQTT in node. A Status node’s message isn’t acted on either, as the node runs its startup as its Broker connects: it warns once per deploy and shows Status node not used . Remove the Status node."
 },
 {
  "title": "Home location node",
  "description": "Settings for the configuration node that holds where the home is, and the sun's position and day worked out from it. It has no wires: nodes that follow the sun choose it.",
  "url": "node-home-location.html",
  "text": "Settings for the configuration node that holds where the home is, and the sun's position and day worked out from it. It has no wires: nodes that follow the sun choose it."
 },
 {
  "title": "Home location node",
  "section": "One place. The sun over it.",
  "description": "A configuration node, like an MQTT broker: it never appears on the canvas and has no inputs or outputs. Nodes ",
  "url": "node-home-location.html#summary",
  "text": "A configuration node, like an MQTT broker: it never appears on the canvas and has no inputs or outputs. Nodes that follow the sun choose it, and Node-RED shares it between them. In the configuration nodes list it shows its name, or “home location”. It has no default place: until both coordinates are set it is an invalid configuration, and says which one is missing or out of range."
 },
 {
  "title": "Home location node",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Coordinates are decimal degrees. Editor settings and exact defa",
  "url": "node-home-location.html#settings",
  "text": "Defaults below are from the editor definition. Coordinates are decimal degrees. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Labels it in the configuration nodes list. Latitude latitude · number Empty Required. From -90 to 90 , north positive. Longitude longitude · number Empty Required. From -180 to 180 , east positive: west of Greenwich is negative. Two decimal places, about a kilometre, are plenty for the sun, and give away less of your address. The place is saved in your flows, as any setting is."
 },
 {
  "title": "Home location node",
  "section": "The sun",
  "description": "The sun is worked out from the solar equations NOAA publishes for its solar calculator (from Meeus, Astronomic",
  "url": "node-home-location.html#sun",
  "text": "The sun is worked out from the solar equations NOAA publishes for its solar calculator (from Meeus, Astronomical Algorithms ), written for this package. Everything is in UTC, so a clock change never moves the sun. Position at any moment: its elevation above the horizon, geometric and as seen through the atmosphere (about half a degree higher at the horizon), and its azimuth, clockwise from true north: 90° east, 180° south, 270° west. Day on any date: sunrise, solar noon and sunset, as the top of the sun crosses a sea-level horizon. Near the poles a day can have no sunset or no sunrise; on the first and last days of the midnight sun or the polar night, only one of the two. Accuracy : within a few hundredths of a degree, and a minute for sunrise and sunset, of the US Naval Observatory’s values, at latitudes from the equator to Svalbard and in both hemispheres. Near the poles, where the sun only just clears the horizon, a sunrise or sunset can be two or three minutes out."
 },
 {
  "title": "Time window",
  "description": "Settings, output and timing for the node that sends on and off at clock times or at sunrise or sunset, on chosen days and between chosen dates each year.",
  "url": "node-time-window.html",
  "text": "Settings, output and timing for the node that sends on and off at clock times or at sunrise or sunset, on chosen days and between chosen dates each year."
 },
 {
  "title": "Time window",
  "section": "On and off, by the clock or the sun.",
  "description": "A daily window of clock times, or of sunrise or sunset with an offset: it sends as the window opens and as it ",
  "url": "node-time-window.html#summary",
  "text": "A daily window of clock times, or of sunrise or sunset with an offset: it sends as the window opens and as it closes, on the days you choose and, if you like, only between two dates each year. Christmas lights from 16:00 to 01:00 between 1 Dec and 6 Jan, say, or garden lighting every evening. In the palette it is time window under home house ; on the canvas it shows its name, or its times. It sends true or false , for any flow, or a scene’s start and end, to wire straight to a scene : the scene holds its lights while the window is open and hands them back to their rooms as it closes, so they go back to how they were. Looking for wiring? Import the Christmas lights example: a time window, a scene, a room, a WLED tree and a Zigbee socket."
 },
 {
  "title": "Time window",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect Refresh msg.payload = \"refresh\" Sends its state again, as when the flows s",
  "url": "node-time-window.html#inputs",
  "text": "Input messages Message Shape Effect Refresh msg.payload = \"refresh\" Sends its state again, as when the flows start. Anything else Any Not used: its status says input not understood , with a warning once per deploy."
 },
 {
  "title": "Time window",
  "section": "Outputs",
  "description": "One output port Port Message 1 true or false : msg.payload true as it opens, false as it closes. a scene’s sta",
  "url": "node-time-window.html#outputs",
  "text": "One output port Port Message 1 true or false : msg.payload true as it opens, false as it closes. a scene’s start and end : msg.scene = {kind: \"start\", by: \"time window\"} as it opens, {kind: \"end\", by: \"time window\"} as it closes. Either way, msg.topic is its name (or time window ) and msg.window = {open, at, next} : whether it’s open, when it was sent, and its next change, as ISO times ( next is null if it never changes). It sends each change once. As the flows start (a deploy or a restart), with On start send its state, it sends its state once: true or false , or a scene’s start if it’s open. A closed window sends no scene end as the flows start, so a deploy never ends a scene someone started by hand; but a scene it started itself is ended then, if its off time passed while Node-RED was down or the node was being redeployed. It remembers that in its context, which a restart keeps only with a context store , as the scene’s own state needs. If someone ends the scene while the window is open, it stays ended until the window next opens."
 },
 {
  "title": "Time window",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-time-window.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label and msg.topic . Mode mode · enum window window : on at On, off at Off. start only ( start ): one message at each On ( true , or a scene’s start) on its days and dates, and nothing else: no Off, nothing as the flows start, and \"refresh\" isn’t used (its status says so). For things that are started, not held: a coffee machine, a watering run. A start missed while Node-RED was down isn’t sent late, nor one more than 5 minutes late (the host asleep or busy): its status says skipped the 07:00 start: 120 min late , with a warning. A node saved before has none, and is a window. On onKind · enum time When it opens: a clock time ( time ), sunrise or sunset . A node saved before 7.3 has none, and is a clock time. On time onTime · string Empty With a clock time, required: a local 24-hour time, HH:MM . On offset onOffset · number 0 With sunrise or sunset: minutes after it, or before it when negative, -720 to 720 . Off offKind · enum time When it closes, as On. Two clock times: an Off earlier than the On closes the next day (16:00 to 01:00). With the sun, a clock Off before 12:00 is after midnight and from 12:00 the same evening, and a sunrise Off after an On from 12:00 is the next morning; a day whose Off would come before its On (sunset to 21:00 in June) doesn’t open, and its status says why: closed today: sunset 21:21 is after 21:00 . Off time offTime · string Empty With a clock time, required: HH:MM , not the same as a clock On time. Off offset offOffset · number 0 With sunrise or sunset, as On offset. Location location · home-location None A home location configuration node, required with sunrise or sunset: where the sun is worked out. Days days · string mon,tue,wed,thu,fri,sat,sun The days it opens on, at least one. An overnight window that opens on Saturday closes on Sunday. From fromDate · string Empty With To, the dates it opens on each year, inclusive: a day and month, such as 1 Dec . Both empty: all year. To toDate · string Empty The last date it opens on, such as 6 Jan . Before From, the range runs across the year end. On start onStart · enum state A window, as the flows start (a deploy or restart): send its state ( state ), or send nothing ( nothing ), for something that mustn’t start again on a restart inside the window. With send nothing it still ends a scene it started if the Off passed meanwhile. \"refresh\" sends the state either way. A node saved before has none, and sends its state. Send send · enum boolean true or false ( boolean ) or a scene’s start and end ( scene ), above. A setting it can’t use (a time that isn’t HH:MM , the same On and Off, an offset out of range, sunrise or sunset without a Location, no days, one date without the other) shows invalid configuration , with the reason in the log."
 },
 {
  "title": "Time window",
  "section": "Timing",
  "description": "Local clock times , worked out for each local date, so a clock change never moves them. Sunrise and sunset are",
  "url": "node-time-window.html#timing",
  "text": "Local clock times , worked out for each local date, so a clock change never moves them. Sunrise and sunset are the sun’s own, from the home location (in UTC, so a clock change never moves them), worked out for each day, plus the offset. A day with no sunrise or sunset there, near the poles, doesn’t open, and the status says no sunset today . Clock changes : a time in the hour skipped in spring happens an hour later; one in the hour repeated in autumn, at its first occurrence. Each happens once. No drift : it waits on one timer for its next change, and works the next one out again at each. Scenes : a scene ends itself after its Safety timer , so set that longer than the window, or to 0, when a time window starts it."
 },
 {
  "title": "Time window",
  "section": "Status",
  "description": "What’s next: open until 01:00 (green), closed until 16:00 Fri or closed until 1 Dec (grey); start only: next s",
  "url": "node-time-window.html#status",
  "text": "What’s next: open until 01:00 (green), closed until 16:00 Fri or closed until 1 Dec (grey); start only: next start 07:00 Mon ."
 },
 {
  "title": "Heating",
  "description": "What it takes, passes on and shows, and its Home Assistant entities: the heating from a zigbee2mqtt heating node, and its controls.",
  "url": "node-heating.html",
  "text": "What it takes, passes on and shows, and its Home Assistant entities: the heating from a zigbee2mqtt heating node, and its controls."
 },
 {
  "title": "Heating",
  "section": "The heating, and whether it’s reporting.",
  "description": "Follows the heating channel of a zigbee2mqtt heating node: wire that node’s first output into it. It passes on",
  "url": "node-heating.html#summary",
  "text": "Follows the heating channel of a zigbee2mqtt heating node: wire that node’s first output into it. It passes on the room temperature, setpoint, mode and whether the heating is on, shows them on its status, and can show Home Assistant when the receiver last reported and whether its reporting is a problem. Its Home Assistant controls send requests on its second output to the zigbee2mqtt heating node, which alone writes to the receiver and confirms it (see Controls ); this node never writes to it. In the palette it is heating under home house ."
 },
 {
  "title": "Heating",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect A reading msg.heating with channel: \"heat\" , from the zigbee2mqtt heating ",
  "url": "node-heating.html#inputs",
  "text": "Input messages Message Shape Effect A reading msg.heating with channel: \"heat\" , from the zigbee2mqtt heating node’s first output: observed , reported or availability An observed reading is passed on; any report, changed or not, is its last reported time; availability sets it online or offline. The other channel’s reading channel not heat Not used: its status says which output it’s wired to, with a warning once per deploy. A request’s result msg.heating = {kind: \"result\", channel: \"heat\", …} , from the same output Shown on the status ( boost 30 min: confirmed ) and passed on, whoever sent the request. Anything else Any Not used: input not understood , with a warning once per deploy."
 },
 {
  "title": "Heating",
  "section": "Outputs",
  "description": "Two output ports Port Message 1 msg.heating = {kind: \"observed\", channel: \"heat\", temperatureC, setpointC, tar",
  "url": "node-heating.html#outputs",
  "text": "Two output ports Port Message 1 msg.heating = {kind: \"observed\", channel: \"heat\", temperatureC, setpointC, targetOff, mode, running, hold, holdDurationMin, displayMode, boost, boostMinutesLeft, observedAt} on each change, with the hold, boost and displayed mode described on the zigbee2mqtt heating page ( mode stays the receiver’s own), and its availability, {kind: \"availability\", channel: \"heat\", online, observedAt} . msg.payload is running (or online ), msg.topic heating . A request’s result is passed on as it came. Each change of a policy’s state is an event too: msg.heating = {kind: \"policy\", policy, channel, from, to, reason, at} (see the heating request contract ). 2 Requests from its controls, for the zigbee2mqtt heating node’s input: msg.heating = {kind: \"request\", channel: \"heat\", id, generation, origin, reason, …} (see requests ). msg.payload is the request in words, such as boost 30 min ."
 },
 {
  "title": "Heating",
  "section": "Controls",
  "description": "Home Assistant is the panel, never the device path. With a Broker and discovery, always announced: a Mode sele",
  "url": "node-heating.html#controls",
  "text": "Home Assistant is the panel, never the device path. With a Broker and discovery, always announced: a Mode select (auto, heat or off), a Target number (5 to 32 °C in half degrees, see the Target ) and an End boost button, on home/<area>/heating/…/set . A boost says its temperature and minutes. Send JSON to home/<area>/heating/boost/set , from a dashboard card, a script or an automation: {\"minutes\": 30, \"setpointC\": 22} minutes is a whole number, 1 to 360; setpointC is 5 to 32 °C in half degrees. Both are needed: a bare number, or JSON missing either or out of range, is refused and says what’s needed. There are no heating Boost buttons: a button sends a fixed payload, which can’t carry a temperature. Hot water keeps its Boost buttons, which say only minutes. Each control becomes a request on output 2, as the heating request contract has it: wire it into the zigbee2mqtt heating node’s input, which sends the receiver one setting and confirms it by reading it back, never from Zigbee2MQTT’s cached state. The result comes back on its first output, is passed on, and shows on the status: boost 30 min at 22°C: sending , then confirmed , or failed (no-read-back) . A control payload that can’t be a request is refused, said on the status with a warning once per deploy for each control. A Boost while the channel is off is refused the same way: ask for a mode first. Waiting for a request’s answer. Last request ( home/<area>/heating/request/state , retained JSON) is the channel’s last request, whoever made it, and what became of it: {\"id\", \"requestId\", \"request\", \"origin\", \"outcome\", \"reason\", \"at\"} . outcome is requested , sending , retry , confirmed , failed or refused (or superseded , by a newer request); reason says why it failed or was refused. A control refused before it became a request (a bare number on boost/set , a field missing, the channel off) is published too, with what was sent as request and id null . To wait for its own answer, a frontend sends an optional \"requestId\" (a string of 1 to 64 characters) with any control, as JSON, and watches for that requestId with a final outcome: confirmed , failed or refused . A longer one is refused. Each control takes JSON beside its plain form, which works as before: Each control’s JSON form Topic Plain JSON mode/set auto , heat or off {\"mode\": \"heat\", \"requestId\": \"…\"} target/set 21.5 {\"target\": 21.5, \"requestId\": \"…\"} : a change in auto is a hold, and the id stays with it to its last outcome ( setpoint-not-kept included) boost/set none: JSON only {\"minutes\": 30, \"setpointC\": 22, \"requestId\": \"…\"} end-boost/set PRESS (any payload) {\"requestId\": \"…\"} A JSON payload missing the control’s field is refused ( as JSON, this control needs \"mode\" ), with its requestId ; JSON that doesn’t parse is taken as plain text, and refused as any value the control doesn’t take. A request has its answer within 90 s: up to 3 sends, 30 s each, before it’s confirmed or failed. In Home Assistant, a Last request sensor whose state is the outcome, with the rest as its attributes; None before any request. A boost or hold the receiver didn’t keep is ended. The zigbee2mqtt heating node confirms a boost or hold only once its setpoint has read back and held for 10 s. If the receiver takes it but doesn’t keep the setpoint (as seen in a schedule’s off period, going back to its 1 °C with the boost’s mode kept, so it heats nothing), the request fails with setpoint-not-kept ; and if a confirmed one later goes back to the schedule’s off, it isn’t being kept either. Another temperature during it (a person turning the wall thermostat) is theirs: shown as read, never ended. Either way the node ends its own boost or hold with an endBoost request of its own ( origin node , reason setpoint-not-kept ), once, says so on its status ( boost not kept: ended ) and warns once per deploy: the receiver didn’t keep the boost’s 21.5 °C (seen in a schedule’s off period); ended . Until it’s ended, Override is unknown , with no target_c , and the Target blank: never a running boost at a temperature the receiver isn’t holding. This only ever stops a boost that does nothing, never starts heat, so it runs whether or not the policies are in dry run. It applies to the node’s own boosts and holds, which it has a record of; a boost made on the receiver is reported as read. Once this is wired, disable or hide the receiver’s own Zigbee2MQTT climate entity in Home Assistant, so only one path commands the receiver. Nothing here decides on its own: a request is sent only for a press, or by a flow wired to the zigbee2mqtt heating node."
 },
 {
  "title": "Heating",
  "section": "The Target",
  "description": "One thermostat-style number: what the heating is aiming for now, by the receiver’s mode, never a device’s own ",
  "url": "node-heating.html#target",
  "text": "One thermostat-style number: what the heating is aiming for now, by the receiver’s mode, never a device’s own value (a receiver’s 1 °C off is blank, as the reading’s targetOff , see the heating request contract ). It never asks for a boost to override: a change in auto is a neutral hold , which the device node carries out as its receiver can. Heat heats to the current Target if there is one, else to Heat target (20.5 °C unless changed); a Boost heats to the temperature it says (see Controls ). Policies keep their own: frost protection heats to a degree above its floor. In auto, the schedule reading is the only source of the Target; a later option to keep the schedule in Node-RED would feed the same reading. The receiver’s own weekly schedule is never written. The Target by mode Mode Target shows Changing it asks for Status Auto The schedule’s current step; blank in an off period A hold at the new target until the schedule’s next change, at most 6 hours, then back to the schedule. Refused with no next change known. auto: schedule 20°C, next 16:30 → 16°C , or off by schedule, next 17:00 → 20°C Heat (manual) The receiver’s setpoint mode: \"heat\" at the new target heat: 20.5°C A boost or hold Its setpoint A hold at the new target with the same end. Refused when the end isn’t known. hold 21°C until 22:00 , boost 21°C until 12:30 Off Blank Refused: heating is off off"
 },
 {
  "title": "Heating",
  "section": "Home Assistant",
  "description": "With Publish set and a Broker , retained under home/<area>/heating/ : Published state Topic suffix Payload /la",
  "url": "node-heating.html#home-assistant",
  "text": "With Publish set and a Broker , retained under home/<area>/heating/ : Published state Topic suffix Payload /last-reported/state When the receiver last reported (ISO), from any report, changed or not; None before the first, which Home Assistant shows as unknown. /reporting/state ON while its reporting is a problem: the receiver offline, or no report for longer than Stale after . OFF after a report within it. None (unknown) until the receiver first reports. /mode/state auto , heat or off , as the receiver’s own app shows it; None while unknown. /boost/state ON while it boosts, OFF otherwise; None while unknown. Only a real boost: a hold the node asked for, which the receiver carries out as a boost, is OFF . /boost-minutes-left/state The boost’s minutes left, 1 to 360; None otherwise. /override/state What overrides the schedule now, one state for every client: schedule (auto), manual (heat with no end), hold (to a time: the node’s own, or one made on the receiver, heat with the hold on and minutes left), boost , off , or unknown with no reading or while its reporting is a problem. /override/attributes JSON: {\"target_c\": 22, \"ends_at\": \"2026-12-24T10:30:00.000Z\"} , each null when not known (no target while off, no end in schedule or manual, or a boost whose minutes can’t be read). /override-ends/state When the hold or boost ends (ISO); None when there’s none, or it can’t be read. /request/state The last request and its outcome, as JSON (see waiting for a request’s answer ); None before any. /schedule/state The heating’s 7-day schedule, read-only, as JSON: {\"source\": \"receiver\", \"days\": [...], \"readAt\": \"...\"} , Monday first, each day’s steps from \"00:00\" , an off period off: true with no setpoint (see a channel’s week ). None until every day has been read. /calling/state ON while the heating calls for heat (the receiver’s running), OFF while idle; None while unknown, or while its reporting is a problem. /room-temperature/state The room temperature the node goes by (°C, to one decimal): the independent room sensor ’s while it gives a current reading, else the receiver’s own while its reporting is no problem; None otherwise. /target/state The Target (°C): blank while off, in a schedule’s off period, or unknown. /frost-protection/state What frost protection is doing. /availability online or offline : this node’s. With discovery, twenty-two entities: its controls, Frost protection (see Frost protection ) (see Controls ) and, read-only, a Last reported timestamp sensor, a Heating reporting problem sensor, a Mode sensor (auto, heat or off), a Boost binary sensor, a Boost minutes left sensor (minutes), an Override sensor, an Override ends timestamp sensor, a Calling for heat binary sensor (heat), a Room temperature sensor (°C), a Last request sensor (see waiting for a request’s answer ) and a Schedule sensor (when the week was read, with the week as its attributes). No climate entity: a thermostat card can be drawn from these, never from the receiver’s Zigbee2MQTT topic. See what reporting proves . Also on its figures: Heating on today, Heating on 7 days and Heating cycles today, Room temperature frozen and Room temperature last changed (see Room temperature frozen ), and Heating warm-up rate and Next schedule change (see Warm-up and schedule ), all blank until known."
 },
 {
  "title": "Heating",
  "section": "A room temperature from a sensor",
  "description": "Besides the receiver’s readings, the heating node takes an independent room temperature on its input: a readin",
  "url": "node-heating.html#room-sensor",
  "text": "Besides the receiver’s readings, the heating node takes an independent room temperature on its input: a readings contract temperature, {source: \"temperature\", payload, unit, observedAt} , and its availability, from any device node, such as the Awair Element or the Shelly Gen1 temperature node. Unwired, nothing changes. Kept apart from the receiver’s. The receiver’s room temperature is what its thermostat tells it; this is what a sensor of your choosing measures. Readings passed on carry it as roomTemperatureC , roomObservedAt and roomAvailable once a sensor is wired, and the status shows room 21.4°C at 12:04 . Units: celsius , or fahrenheit converted; any other unit is refused, said on the status with a warning once per deploy. A device’s other measurements ( humidity , co2 , voc , pm25 , air-quality-score ) are ignored quietly: valid readings, just not this node’s, so a multi-measurement node can be wired straight in. Anything that isn’t a reading is still refused visibly. Time: never back in time (a reading older than the one kept changes nothing), stale after Stale after with no new reading, and not shown while unavailable. Home Assistant: nothing new. The sensor’s own node already gives Home Assistant its temperature; a copy here would be a duplicate. Which room temperature each figure uses Value or figure Uses Why The status’s 18.4°C → 21°C , temperatureC The receiver’s What the receiver says. The status’s room 21.4°C , roomTemperatureC The sensor’s What the sensor measures. Room temperature frozen, Room temperature last changed The receiver’s A check on the receiver: a sensor’s normal, unchanged reading isn’t broken. Heating warm-up rate The sensor’s, once one has given a reading; else the receiver’s An independent measurement, often finer than the receiver’s 0.1 °C steps, and unaffected when the receiver’s room temperature freezes. Each is learned apart, never mixed: after a sensor is wired, the rate is blank until 3 of its runs are learned."
 },
 {
  "title": "Heating",
  "section": "Room temperature frozen",
  "description": "A receiver sends its room temperature when it changes by 0.1 °C or more, and at least hourly, and Zigbee2MQTT ",
  "url": "node-heating.html#room-temperature-frozen",
  "text": "A receiver sends its room temperature when it changes by 0.1 °C or more, and at least hourly, and Zigbee2MQTT repeats the whole state on every message. So a receiver that keeps reporting while its room temperature hasn’t moved by 0.1 °C for Frozen after hours has a frozen room temperature : the device is still reporting, but the temperature it reports isn’t changing. That can be a stuck sensor, flat batteries, or cached values; on a receiver fed by a separate thermostat (a wireless thermostat sending the room temperature to a boiler receiver), the usual cause is a lost thermostat-to-receiver link. That is what this check says, and all it says. Frozen ( Room temperature frozen on, status room temperature frozen ) once the receiver is reporting and its room temperature hasn’t changed by 0.1 °C for that long, checked on the node’s own timer. Before any change it’s measured from when the node first saw the temperature. Clear on a 0.1 °C change. The same value sent again, such as a cached state Zigbee2MQTT repeats, isn’t a change. Unknown (blank) while Frozen after is empty (the default: there’s no assumed value), while the receiver is offline or stale, or before a room temperature. Room temperature last changed says when it last moved; blank until it has. Both are kept across restarts. The room temperature is the receiver’s own for now; it could later be compared with other room sensors."
 },
 {
  "title": "Heating",
  "section": "Warm-up and schedule",
  "description": "Heating warm-up rate (°C/h), learned from real runs while the heating runs, as the hot water’s heat-up is: eac",
  "url": "node-heating.html#warm-up-and-schedule",
  "text": "Heating warm-up rate (°C/h), learned from real runs while the heating runs, as the hot water’s heat-up is: each run’s rise to its peak over the time to it, so the level part once the room is warm doesn’t count. A room heats slowly and is reported on a 0.1 °C change or hourly, so a run counts at 1 °C over at least 30 minutes (the 0.1 °C step is then at most a tenth of it), with readings up to 70 minutes apart. The median of the last 10 runs, once there are 3. Kept across restarts. Next schedule change : when the receiver’s own schedule next changes, as the receiver last reported it , not what it may do. What it says now is the Target in auto. The schedule reading. A device node gives this node its receiver’s schedule as a neutral reading on the heat channel, so another receiver’s device node can supply one too: msg.heating · the schedule reading this node takes {kind: \"schedule\", channel: \"heat\", currentSetpointC, currentOff, nextSetpointC, nextOff, nextChangeAt, observedAt} currentSetpointC and nextSetpointC are °C or null , with currentOff and nextOff true for an off step; nextChangeAt is ISO or null . The device node sends one whenever what the schedule says changes, worked out at local time; null s mean it doesn’t know (no schedule for today). This node keeps the last one, passes it on and shows it."
 },
 {
  "title": "Heating",
  "section": "On-time and cycles",
  "description": "From the channel’s running state, kept in the node’s context so they survive a restart with a file context sto",
  "url": "node-heating.html#figures",
  "text": "From the channel’s running state, kept in the node’s context so they survive a restart with a file context store: On today : minutes on since local midnight, and on 7 days : hours on today and over the six days before. A day of a clock change is 23 or 25 hours long, and a stretch across midnight is split between the two days. Cycles today : how often it went from off to on, between two known readings. Gaps are unknown, not on or off. Time is counted between known moments, and never more than Stale after past the last report; while the receiver is offline nothing is counted, and coming back on isn’t counted as a start. With a Broker: Heating on today (min), Heating on 7 days (h) and Heating cycles today , always announced and blank (unknown) until known. The status adds 2h 10m on today, 3 cycles once there’s any."
 },
 {
  "title": "Heating",
  "section": "What reporting proves",
  "description": "Reporting is a problem while the receiver is offline, or once it hasn’t reported for longer than Stale after ,",
  "url": "node-heating.html#freshness",
  "text": "Reporting is a problem while the receiver is offline, or once it hasn’t reported for longer than Stale after , checked on the node’s own timer, so silence shows without another message. A fresh report clears it. Until the receiver first reports, it is unknown: an online availability alone, which a retained message can carry, doesn’t say it is reporting. It proves the receiver reported, not that a value is new. Zigbee2MQTT sends a device’s whole cached state in every message (its cache_state setting, on by default), so a report doesn’t show which values the receiver just sent. An unchanged temperature is not stale because it hasn’t changed. A Zigbee2MQTT restart can look like a report. Zigbee2MQTT can send its cached state again when it starts ( cache_state_send_on_startup , on by default). Turn on its last_seen setting and each message says when the receiver itself was last heard: the node then takes that time, so a cached state sent again refreshes nothing. Without it, the time a message arrives is taken. Why 30 minutes. A receiver can go several minutes between reports, and send bursts milliseconds apart when it does, so a few minutes would raise it falsely. Zigbee2MQTT’s own availability marks a mains device offline after 10 minutes of silence and a failed ping, which covers a receiver that has gone; this covers one that still answers but has stopped reporting. 30 minutes is three of those windows, so a receiver reporting at about that rate can miss two reports without raising it. Watch Last reported and set your own."
 },
 {
  "title": "Heating",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-heating.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Stale after staleMinutes · number 30 Minutes without a report from the receiver before its reporting is a problem; 0 never. A node saved before 7.7 reads as 30. Frozen after frozenAfterHours · number Empty Hours of an unchanged room temperature, while the receiver reports, before it counts as frozen; more than 0, at most 168. Empty, the default, is off: there’s no assumed value. Heat target heatTargetC · number 20.5 °C, 5 to 32 in half degrees: what Heat heats to when there’s no current Target (heating off, or a schedule’s off period). Frost below frostBelowC · number Empty The floor for frost protection , 4 to 15 °C in half degrees. Empty, the default, is off. Dry run dryRun · boolean true A policy sends nothing and says what it would ask for ( would boost ). On for a new node, and for one saved before the setting existed; turn it off for the policy to act. Publish homeAssistant · enum off Don’t publish ( off ), MQTT state ( state ), or MQTT state and Home Assistant discovery ( discovery ). Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes. Needed to publish. Area area · string Empty Its name in topics, home/<area>/heating/… , such as house . Needed to publish; no default. Discovery prefix discoveryPrefix · string homeassistant Home Assistant’s discovery topic prefix. Must not be empty or contain + or # . New nodes use node-based Home Assistant identifiers ( idScheme = \"node\" ), set when a node is added from the palette; it is not an editor setting."
 },
 {
  "title": "Heating",
  "section": "Frost protection",
  "description": "A floor the house isn’t let fall below, even with the heating off. Off until Frost below is set: no default. T",
  "url": "node-heating.html#frost-protection",
  "text": "A floor the house isn’t let fall below, even with the heating off. Off until Frost below is set: no default. The temperature it judges : the independent room sensor ’s while current (and never one more than 2 hours old, even with Stale after 0); else the receiver’s while it reports and isn’t frozen; else it can’t judge, does nothing, and says so ( unknown ). Below the floor , it asks for a 60-minute heating boost to a degree above it, on output 2 through the heating request contract , and renews it when the receiver ends it while still below that. A degree above the floor it stops. What it says is what it saw : boosted while the receiver stays idle for 10 minutes, it says not heating (frost boost requested but receiver not heating), never that it heated. Never lowers the target : it asks nothing while the receiver is already heating, or already aims for a degree above the floor or more (the schedule at 21 °C, say): a boost to the floor + 1 would lower it. The floor holds with the heating off : setting the Mode to off doesn’t stop frost protection. Below the floor with the heating off, it asks for heat at a degree above the floor (never a boost, which wouldn’t end in off), and off again once there, as it was, while the receiver still shows that heat. A boost, another setpoint or another mode since then (in Home Assistant or the receiver’s own app) is a person’s: it leaves their choice alone and doesn’t restore off. If restoring off fails, it says not heating (heating left on at 8°C: restore to off failed) and asks again after 10 minutes, 3 times at most. Only an empty Frost below , or Dry run, stops frost protection. Waits for the receiver : until the receiver’s mode is known (after a restart, before its first reading), it asks nothing and says unknown (waiting for the receiver’s reading). Finding the heating in manual heat at exactly the floor + 1 with no record of asking (after a redeploy without a context store), it says so rather than undoing it: set the Mode. Dry run says would heat to 8°C (heating off, below frost floor) . Not fought : after anyone else’s request (a person’s control), it waits 10 minutes before asking ( waiting ). Bounded : a request that failed isn’t asked again for 10 minutes; one with no result 10 minutes after it was asked (its result lost to a redeploy or a restart) counts as failed. Dry run , on for a new node, sends nothing: would boost , with why. With a Broker, always announced: Frost protection ( frost-protection/state : off , unknown , ok , boosting , would boost , not heating or waiting ). Every decision is traced; the status adds frost boosting and the like when it isn’t ok or off."
 },
 {
  "title": "Heating",
  "section": "Status",
  "description": "on 19.5°C → 20°C (heat) (yellow while on, green while off), then reported 12:04 ; offline · reported 11:40 whi",
  "url": "node-heating.html#status",
  "text": "on 19.5°C → 20°C (heat) (yellow while on, green while off), then reported 12:04 ; offline · reported 11:40 while the receiver is offline. While it boosts: on 19.5°C → 20°C (heat) · boost 30m . The mode in brackets is the displayed one, or the receiver’s own when that isn’t known. not reporting · reported 11:40 (red ring) once it is stale; waiting for a report (grey ring) until the receiver first reports."
 },
 {
  "title": "Hot water",
  "description": "What it takes, passes on and shows, and its Home Assistant entities: the hot water from a zigbee2mqtt heating node, and its controls.",
  "url": "node-hot-water.html",
  "text": "What it takes, passes on and shows, and its Home Assistant entities: the hot water from a zigbee2mqtt heating node, and its controls."
 },
 {
  "title": "Hot water",
  "section": "The hot water, and whether it’s reporting.",
  "description": "Follows the hot water channel of a zigbee2mqtt heating node: wire that node’s second output into it. It passes",
  "url": "node-hot-water.html#summary",
  "text": "Follows the hot water channel of a zigbee2mqtt heating node: wire that node’s second output into it. It passes on the mode and whether the hot water is on, shows them on its status, and can show Home Assistant when the receiver last reported and whether its reporting is a problem. Its Home Assistant controls send requests on its second output to the zigbee2mqtt heating node, which alone writes to the receiver and confirms it (see Controls ); this node never writes to it. In the palette it is hot water under home house . It never passes on the receiver’s hot water temperature, which is the receiver’s nominal value, not the cylinder’s: the cylinder’s comes from a probe of its own on the node’s input."
 },
 {
  "title": "Hot water",
  "section": "Inputs",
  "description": "Input messages Message Shape Effect A reading msg.heating with channel: \"water\" , from the zigbee2mqtt heating",
  "url": "node-hot-water.html#inputs",
  "text": "Input messages Message Shape Effect A reading msg.heating with channel: \"water\" , from the zigbee2mqtt heating node’s second output: observed , reported or availability An observed reading is passed on; any report, changed or not, is its last reported time; availability sets it online or offline. The other channel’s reading channel not water Not used: its status says which output it’s wired to, with a warning once per deploy. A request’s result msg.heating = {kind: \"result\", channel: \"water\", …} , from the same output Shown on the status ( boost 30 min: confirmed ) and passed on, whoever sent the request. Anything else Any Not used: input not understood , with a warning once per deploy. A cylinder temperature (optional) A temperature reading from a probe on the cylinder: {source: \"temperature\", payload, unit: \"celsius\" or \"fahrenheit\", observedAt} (fahrenheit converted to °C); the older {source: \"temperature\", payload} or a plain number in msg.payload still works Kept, passed on and shown with its observedAt (or when it came). Never the receiver’s water temperature. Not a number, a unit that isn’t a temperature’s, or another source’s reading: refused, said on the status with a warning once per deploy. The probe’s availability (optional) {source: \"temperature\", payload: null, available} Unavailable: its last value is dropped, shown as cylinder unavailable since 12:05 , and None in Home Assistant until its next reading."
 },
 {
  "title": "Hot water",
  "section": "Outputs",
  "description": "Two output ports Port Message 1 msg.heating = {kind: \"observed\", channel: \"water\", mode, running, hold, holdDu",
  "url": "node-hot-water.html#outputs",
  "text": "Two output ports Port Message 1 msg.heating = {kind: \"observed\", channel: \"water\", mode, running, hold, holdDurationMin, displayMode, boost, boostMinutesLeft, observedAt} on each change, with the hold, boost and displayed mode described on the zigbee2mqtt heating page ( mode stays the receiver’s own), and cylinderTemperatureC , cylinderObservedAt and cylinderAvailable , the probe’s last reading, its time and whether it can be read ( null before the first; the temperature null while it can’t); a probe’s reading is passed on the same way, with the receiver’s last values. Its observedAt is then the probe’s time, the newer of the two, while mode and running are as the receiver last said them; to store every reading as it was taken, store from the zigbee2mqtt heating node, as the InfluxDB history guide does. And its availability, {kind: \"availability\", channel: \"water\", online, observedAt} . msg.payload is running (or online ), msg.topic hot-water . A request’s result is passed on as it came. Each change of a policy’s state is an event too: msg.heating = {kind: \"policy\", policy, channel, from, to, reason, at} (see the heating request contract ). 2 Requests from its controls, for the zigbee2mqtt heating node’s input: msg.heating = {kind: \"request\", channel: \"water\", id, generation, origin, reason, …} (see requests ). msg.payload is the request in words, such as boost 30 min ."
 },
 {
  "title": "Hot water",
  "section": "Controls",
  "description": "There’s no Setpoint for hot water: the receiver’s hot water channel is on or off, with a fixed setpoint of its",
  "url": "node-hot-water.html#controls",
  "text": "There’s no Setpoint for hot water: the receiver’s hot water channel is on or off, with a fixed setpoint of its own, so its Boost asks only for minutes. Home Assistant is the panel, never the device path. With a Broker and discovery, always announced: a Mode select (auto, heat or off), a Boost 60 min button and an End boost button, on home/<area>/hot-water/…/set . A hot water boost is exactly 60 minutes: the receiver this node is used with runs a hot water boost for 60 minutes whatever is written, so the zigbee2mqtt heating node refuses any other length ( this receiver boosts hot water for exactly 60 minutes ), shown on the status as a refused request. Use Boost 60 min, or send 60 to boost/set ; there’s no Boost 30 min button. Each control also takes JSON with an optional \"requestId\" , echoed on its Last request : {\"mode\": \"auto\", \"requestId\": \"…\"} , {\"minutes\": 60, \"requestId\": \"…\"} on boost/set , and {\"requestId\": \"…\"} on end-boost/set ; the plain forms work as before. Each press becomes a request on output 2, as the heating request contract has it: wire it into the zigbee2mqtt heating node’s input, which sends the receiver one setting and confirms it by reading it back, never from Zigbee2MQTT’s cached state. The result comes back on its first output, is passed on, and shows on the status: boost 30 min: sending , then confirmed , or failed (no-read-back) . A control payload that can’t be a request is refused, said on the status with a warning once per deploy. A Boost while the channel is off is refused the same way: ask for a mode first. Once this is wired, disable or hide the receiver’s own Zigbee2MQTT climate entity in Home Assistant, so only one path commands the receiver. Nothing here decides on its own: a request is sent only for a press, or by a flow wired to the zigbee2mqtt heating node."
 },
 {
  "title": "Hot water",
  "section": "Home Assistant",
  "description": "With Publish set and a Broker , retained under home/<area>/hot-water/ : Published state Topic suffix Payload /",
  "url": "node-hot-water.html#home-assistant",
  "text": "With Publish set and a Broker , retained under home/<area>/hot-water/ : Published state Topic suffix Payload /last-reported/state When the receiver last reported (ISO), from any report, changed or not; None before the first, which Home Assistant shows as unknown. /reporting/state ON while its reporting is a problem: the receiver offline, or no report for longer than Stale after . OFF after a report within it. None (unknown) until the receiver first reports. /mode/state auto , heat or off , as the receiver’s own app shows it; None while unknown. /boost/state ON while it boosts, OFF otherwise; None while unknown. /boost-minutes-left/state The boost’s minutes left, 1 to 360; None otherwise. /override/state What overrides the schedule now: schedule , manual (hot water has no hold, so heat is manual), boost , off , or unknown with no reading or while its reporting is a problem. /override/attributes JSON: {\"target_c\": null, \"ends_at\": \"2026-12-24T10:30:00.000Z\"} , each null when not known. /override-ends/state When the boost ends (ISO); None when there’s none, or it can’t be read. /request/state The last request and its outcome, as JSON (see waiting for a request’s answer ); None before any. /schedule/state The hot water’s 7-day schedule, read-only, as JSON: {\"source\": \"receiver\", \"days\": [...], \"readAt\": \"...\"} , Monday first, each day’s steps from \"00:00\" , on or off, with no setpoint (see a channel’s week ). None until every day has been read. /calling/state ON while the hot water calls for heat (the receiver’s running), OFF while idle; None while unknown, or while its reporting is a problem. /cylinder-temperature/state The probe’s last reading in °C; None until the first. /ready-at/state When it estimates the cylinder will be ready (ISO, to the minute); None when it can’t say, it’s ready already, or Ready at is empty. /ready/state ON at or above Ready at , OFF below it, None without a current probe reading, or while Ready at is empty. /hygiene-due/state , /hygiene-policy/state The hygiene policy ’s: due or not, and what it’s doing. /availability online or offline : this node’s. With discovery, twenty-six entities: its controls (see Controls ), Hygiene due and Hygiene policy (see Hygiene policy ) and, read-only, a Last reported timestamp sensor, a Hot water reporting problem sensor, a Mode sensor (auto, heat or off), a Boost binary sensor, a Boost minutes left sensor (minutes), an Override sensor and an Override ends timestamp sensor, a Calling for heat binary sensor, a Last request sensor (its last request and outcome, as on the heating node ), a Schedule sensor (when the week was read, with the week as its attributes), a Cylinder temperature sensor (°C), a Hot water ready at timestamp sensor and a Hot water ready binary sensor. These two are always there; while Ready at is empty, or nothing can be said, they’re blank (unknown in Home Assistant), which a dashboard can show as n/a. No climate entity. See what reporting proves . Also on its figures: Hot water on today, Hot water on 7 days and Hot water cycles today, all blank until known. And Last hygiene heat, Hours since hygiene heat, Cylinder cool-down rate, Cylinder min today and Cylinder max today (see Cylinder figures ). The cylinder temperature is kept and published in °C. Home Assistant shows a temperature sensor in its own unit system, so it appears in °F where that is set: no unit setting is needed here."
 },
 {
  "title": "Hot water",
  "section": "When it will be ready",
  "description": "With a cylinder probe on its input and Ready at set, the node says when the hot water will be ready: ready , r",
  "url": "node-hot-water.html#ready",
  "text": "With a cylinder probe on its input and Ready at set, the node says when the hot water will be ready: ready , ready in ~25 min or ready at ~07:40 on its status, and in Home Assistant. It is an estimate, learned from this cylinder’s own reheats; it never sends anything to the receiver. Ready is measured: the probe’s current reading at or above Ready at . With Ready at empty (the default) nothing is said of readiness: what counts as ready is yours to set. It learns how fast the cylinder heats while the receiver’s hot water runs, from the probe’s readings only. Running means the receiver’s hot water window is open, not that the cylinder is heating: once the cylinder’s own thermostat is satisfied its temperature levels off for the rest of the window. So a run’s rate is its rise to its highest reading over the time to it; the level part after doesn’t count. A run counts once that has risen at least 3 °C over at least 10 minutes: over that span a probe’s resolution (0.0625 to 0.1 °C) and timing add well under 5% to the rate, and a short burst isn’t learned from. A gap of more than 10 minutes in the probe’s readings starts the run again. The rate it uses is the median of the last 10 runs. How fast a cylinder reheats varies, with water drawn mid-reheat and with the boiler heating the house at the same time; the median of recent runs absorbs that, so one odd run doesn’t drag it. It needs 3 runs first. It says nothing it can’t back : no estimate before 3 runs, while the probe is unavailable or its reading is more than 10 minutes old, while the receiver is offline, or while the hot water isn’t heating and the cylinder is below Ready at. What it has learned is kept in the node’s context, so it survives a restart with a file context store, as the rest of its state does. It doesn’t learn how fast the cylinder cools : standing loss is slow and swamped by water drawn off, which it can’t see."
 },
 {
  "title": "Hot water",
  "section": "Cylinder figures",
  "description": "From the cylinder probe, kept in the node’s context across restarts, each blank until known: Last hygiene heat",
  "url": "node-hot-water.html#cylinder-figures",
  "text": "From the cylinder probe, kept in the node’s context across restarts, each blank until known: Last hygiene heat : when the probe last read at or above Hygiene at , and Hours since hygiene heat . Hygiene at has no default: empty is off, and both stay blank. Cylinder cool-down rate (°C/h): learned while the hot water is off, from spans of the probe’s readings. A span ends when the hot water runs or the readings stop for more than 10 minutes; a fall of 1 °C or more between two readings is water drawn off, so the span ends at the reading before it and a new one starts after. A span counts at two hours or more and a fall of 0.2 °C (the probe’s 0.1 °C step is then at most half of it). The median of the last 10 spans, once there are 3. Cylinder min today and Cylinder max today : its lowest and highest reading since local midnight; blank after midnight until a reading."
 },
 {
  "title": "Hot water",
  "section": "On-time and cycles",
  "description": "From the channel’s running state, kept in the node’s context so they survive a restart with a file context sto",
  "url": "node-hot-water.html#figures",
  "text": "From the channel’s running state, kept in the node’s context so they survive a restart with a file context store: On today : minutes on since local midnight, and on 7 days : hours on today and over the six days before. A day of a clock change is 23 or 25 hours long, and a stretch across midnight is split between the two days. Cycles today : how often it went from off to on, between two known readings. Gaps are unknown, not on or off. Time is counted between known moments, and never more than Stale after past the last report; while the receiver is offline nothing is counted, and coming back on isn’t counted as a start. With a Broker: Hot water on today (min), Hot water on 7 days (h) and Hot water cycles today , always announced and blank (unknown) until known. The status adds 2h 10m on today, 3 cycles once there’s any."
 },
 {
  "title": "Hot water",
  "section": "What reporting proves",
  "description": "Reporting is a problem while the receiver is offline, or once it hasn’t reported for longer than Stale after ,",
  "url": "node-hot-water.html#freshness",
  "text": "Reporting is a problem while the receiver is offline, or once it hasn’t reported for longer than Stale after , checked on the node’s own timer, so silence shows without another message. A fresh report clears it. Until the receiver first reports, it is unknown: an online availability alone, which a retained message can carry, doesn’t say it is reporting. It proves the receiver reported, not that a value is new. Zigbee2MQTT sends a device’s whole cached state in every message (its cache_state setting, on by default), so a report doesn’t show which values the receiver just sent. An unchanged temperature is not stale because it hasn’t changed. A Zigbee2MQTT restart can look like a report. Zigbee2MQTT can send its cached state again when it starts ( cache_state_send_on_startup , on by default). Turn on its last_seen setting and each message says when the receiver itself was last heard: the node then takes that time, so a cached state sent again refreshes nothing. Without it, the time a message arrives is taken. Why 30 minutes. A receiver can go several minutes between reports, and send bursts milliseconds apart when it does, so a few minutes would raise it falsely. Zigbee2MQTT’s own availability marks a mains device offline after 10 minutes of silence and a failed ping, which covers a receiver that has gone; this covers one that still answers but has stopped reporting. 30 minutes is three of those windows, so a receiver reporting at about that rate can miss two reports without raising it. Watch Last reported and set your own. The cylinder temperature has no stale setting of its own: its status shows when the probe last read, and cylinderObservedAt carries it."
 },
 {
  "title": "Hot water",
  "section": "Settings",
  "description": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default M",
  "url": "node-hot-water.html#settings",
  "text": "Defaults below are from the editor definition. Editor settings and exact defaults Setting / property Default Meaning Name name · string Empty Display label. Stale after staleMinutes · number 30 Minutes without a report from the receiver before its reporting is a problem; 0 never. A node saved before 7.7 reads as 30. Ready at readyAtC · number Empty The cylinder probe’s °C at which the hot water counts as ready, 20 to 80. Empty, the default, means no readiness at all: nothing is assumed, so set it to turn the estimate on. It learns meanwhile, so the estimate is there as soon as it’s set. Hygiene at hygieneAtC · number Empty The cylinder probe’s °C a hygiene heat must reach, 40 to 80. Empty, the default, is off: there’s no assumed value. Hygiene every hygieneEveryDays · number Empty Days between hygiene heats, 1 to 60, for the hygiene policy . Empty, the default, is off; set, it needs the window and Hygiene at. Hygiene window start hygieneWindowStart · string Empty When the policy may boost, HH:MM local time. Empty with Hygiene every: off. Hygiene window end hygieneWindowEnd · string Empty When it stops, HH:MM; before the start, the window spans midnight. Dry run dryRun · boolean true A policy sends nothing and says what it would ask for ( would boost ). On for a new node, and for one saved before the setting existed; turn it off for the policy to act. Publish homeAssistant · enum off Don’t publish ( off ), MQTT state ( state ), or MQTT state and Home Assistant discovery ( discovery ). Broker broker · mqtt-broker None Node-RED’s MQTT broker node, through which it publishes. Needed to publish. Area area · string Empty Its name in topics, home/<area>/hot-water/… , such as house . Needed to publish; no default. Discovery prefix discoveryPrefix · string homeassistant Home Assistant’s discovery topic prefix. Must not be empty or contain + or # . New nodes use node-based Home Assistant identifiers ( idScheme = \"node\" ), set when a node is added from the palette; it is not an editor setting."
 },
 {
  "title": "Hot water",
  "section": "Hygiene policy",
  "description": "A weekly (or as set) hygiene heat of the cylinder, in a window of your choosing, such as overnight. Off until ",
  "url": "node-hot-water.html#hygiene-policy",
  "text": "A weekly (or as set) hygiene heat of the cylinder, in a window of your choosing, such as overnight. Off until Hygiene every and the window are set, with Hygiene at : none has a default. Due when the last hygiene heat (the probe at or above Hygiene at) is older than Hygiene every, or none has been seen. In the window , it asks for a 60-minute hot water boost on output 2, through the heating request contract , and renews it when the receiver ends it while still due: a receiver may cut a boost short at its own schedule’s next change. It renews only once the receiver has been seen boosting since its request. It stops when the probe reads Hygiene at ( done ), or when the window ends (still due , until the next). Reached during its own boost, it ends that boost with one endBoost request, which goes back to what the receiver did before: its schedule, after a boost from it. It never ends a boost it didn’t start (a control’s, or the receiver’s own app’s), and an end that fails is said ( done , ending its boost failed) and traced, not asked again. Never over the person’s off : with the hot water off it asks nothing and says hot water off ; until the receiver’s mode is known (before its first reading), it asks nothing either (waiting for the receiver’s reading). Needs the probe : it boosts only with a current cylinder probe reading (available, and within Stale after ), else asks nothing and says no reading (no cylinder reading). Stops after 2 nights : after 2 windows in a row that it boosted in and ended without reaching Hygiene at, it asks nothing and says failed : hygiene not reached in 2 nights, check the probe and the cylinder thermostat. A reading at Hygiene at, or a deploy, starts it again. Bounded : at most 4 boosts a window, then failed , saying why, until the next window; a request that failed isn’t asked again for 10 minutes. What it says is what it saw : boosting says whether the receiver reports heating, and never that the water heated; only the probe says that. Dry run , on for a new node, sends nothing: would boost , with why. With a Broker, always announced: Hygiene due ( hygiene-due/state : ON , OFF , or None while off) and Hygiene policy ( hygiene-policy/state : off , idle , due , boosting , done , would boost , failed , hot water off or no reading ). Every decision is traced."
 },
 {
  "title": "Hot water",
  "section": "Status",
  "description": "off (auto) (yellow while on, green while off), then reported 12:04 ; offline · reported 11:40 while the receiv",
  "url": "node-hot-water.html#status",
  "text": "off (auto) (yellow while on, green while off), then reported 12:04 ; offline · reported 11:40 while the receiver is offline. While it boosts: on (heat) · boost 30m . The mode in brackets is the displayed one, or the receiver’s own when that isn’t known. With a probe: off (auto) · cylinder 52.5°C at 12:04 · reported 12:00 ; the time is when the probe last read, so an old one is a stale reading. not reporting · reported 11:40 (red ring) once it is stale; waiting for a report (grey ring) until the receiver first reports. With a probe and Ready at set, its readiness follows: · ready , · ready in ~25 min or · ready at ~07:40 ."
 },
 {
  "title": "Theatre MQTT contract",
  "description": "The topics, payloads and guarantees of the whole-theatre MQTT contract: one request topic in, retained state topics out, and an optional Home Assistant panel.",
  "url": "contract-theatre-mqtt.html",
  "text": "The topics, payloads and guarantees of the whole-theatre MQTT contract: one request topic in, retained state topics out, and an optional Home Assistant panel."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "One request in. Retained state out.",
  "description": "The theatre state contract node bridges the theatre activity controller to MQTT and, optionally, Home Assistan",
  "url": "contract-theatre-mqtt.html#summary",
  "text": "The theatre state contract node bridges the theatre activity controller to MQTT and, optionally, Home Assistant, without moving policy into flow wiring. It accepts activity requests on one topic, passes them on as intents, and publishes each controller snapshot as retained state topics. Looking for wiring? Follow the Home theatre guide for the full flow, and Home Assistant for the optional panel."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Public contract",
  "description": "Each surface of the contract carries a fixed shape and keeps one invariant. Public contract Surface Contract I",
  "url": "contract-theatre-mqtt.html#contract",
  "text": "Each surface of the contract carries a fixed shape and keeps one invariant. Public contract Surface Contract Invariant Request Unique request ID, configured activity and timestamp Retained requests are inert Desired state Activity and generation One current request identity Target evidence Status, observation time, classification and failure Older evidence cannot overwrite newer evidence Outcome Current activity, phase, readiness and failure Ready requires all mandatory targets Operations Latency, retries, fallbacks, outcomes and objective status Expected waiting does not become a false failure"
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Base topic",
  "description": "Every topic sits under one base topic. With the contract node's Base topic setting empty, it is home/<area>/th",
  "url": "contract-theatre-mqtt.html#base-topic",
  "text": "Every topic sits under one base topic. With the contract node's Base topic setting empty, it is home/<area>/theatre , made from the node's Area ; set it to use any concrete MQTT topic instead. Leading and trailing slashes are dropped, and wildcards ( + , # ) are refused. Below, <base> stands for it."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Request",
  "description": "Send requests to <base>/request , not retained. The payload is a JSON object (a string or buffer is parsed as ",
  "url": "contract-theatre-mqtt.html#request",
  "text": "Send requests to <base>/request , not retained. The payload is a JSON object (a string or buffer is parsed as JSON): Request · <base>/request { \"requestId\": \"movie-0001\", \"activity\": \"movie\", \"requestedAt\": \"2026-01-01T20:00:00.000Z\" } Request fields Field Rule requestId Required and unique per request: starts with a letter or digit, then up to 127 letters, digits, . , _ , : or - . Repeating the latest request's ID with the same activity is a duplicate, not a new request; reusing it for another activity is an error. Only the latest request is compared: an older ID sent again is a new request. activity Required; must be one of the activities configured in the contract's Activities JSON . requestedAt Optional ISO timestamp; when absent, the time of receipt. A new request takes the next generation and resumes automation. On acceptance the contract publishes desired , sets phase to requested , clears failure and sets readiness to unknown until the controller reports. Retained requests are inert A request that arrives retained is ignored and traced as retained-request , so a broker replaying an old request never starts an activity. Command and request topics must not be retained."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Retained state topics",
  "description": "Every publication below is retained, so a restarted subscriber rebuilds the theatre's state at once. A snapsho",
  "url": "contract-theatre-mqtt.html#state-topics",
  "text": "Every publication below is retained, so a restarted subscriber rebuilds the theatre's state at once. A snapshot from an older generation than the current request is ignored as stale-generation . Each topic is published only when its payload changes, leaving aside the fields that only say when or how long ago something was seen ( observedAt , evaluatedAt , and in metrics each target’s observationAgeMs ): a steady activity whose targets keep re-confirming publishes nothing new, so Home Assistant records no change for every refresh. A target’s health therefore keeps the time it last changed, not the time it was last confirmed; a target that stops answering is still shown, as readiness going degraded with the target named stale or no-response in transition . Each startup, and with a Broker each connect, publishes every topic again with the next snapshot, in case the broker lost them. Retained state topics Topic Payload <base>/desired JSON {requestId, generation, activity, requestedAt} of the current request, or null when there is none. <base>/current The current activity, or unknown . <base>/phase The controller's phase, for example idle , requested , preparing , transitioning , confirming , waiting_for_source , ready , manual_override , recovering or failed . <base>/transition JSON {startedAt, completedAt, degraded} : when the latest transition started and finished, and which targets it left degraded (each {target, reason} ). <base>/failure The failure of the latest transition, or null . <base>/readiness unknown , available , degraded or unavailable . <base>/metrics Transition and per-target counters; see Metrics . <base>/slo The operational objective assessment; see Operational objective . <base>/slo/breach ON while the objective is breached, otherwise OFF . <base>/health/<target> One per target ( display , avr , source , lighting , backlighting ): JSON {status, observedAt, classification, failure, details} ; status is unknown until the target reports. <base>/availability online or offline : whether the contract node is running. See Readiness and availability . Display, AVR and backlighting are mandatory targets; lighting is optional, so its failure degrades a transition instead of failing it. The source is required or optional per profile, by its readiness. One exception, in recovery: a backlight that didn’t answer the recovery probe is unobserved (the display and AVR must answer), and the recovered activity is degraded rather than failed until it reports."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Readiness and availability",
  "description": "These are two different questions on two topics. <base>/readiness says whether the theatre is ready: unknown ,",
  "url": "contract-theatre-mqtt.html#readiness-availability",
  "text": "These are two different questions on two topics. <base>/readiness says whether the theatre is ready: unknown , available , degraded or unavailable . Ready requires all mandatory targets. Before 4.0 this value was on <base>/availability . <base>/availability says whether the contract node is running: online once the flows have started, offline as it stops. Home Assistant shows the theatre entities as available only while it is online . On a full deploy, a restart or a shutdown, Node-RED closes the broker connection at the same moment, so set the MQTT broker node's Birth message to online and its Close message and Will message to offline , all retained, on <base>/availability ."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Metrics",
  "description": "<base>/metrics exposes transition latency and outcome counts plus per-target evidence. Before the first snapsh",
  "url": "contract-theatre-mqtt.html#metrics",
  "text": "<base>/metrics exposes transition latency and outcome counts plus per-target evidence. Before the first snapshot it carries zeros: Metrics · <base>/metrics { \"requests\": 0, \"ready\": 0, \"failed\": 0, \"superseded\": 0, \"manualOverrides\": 0, \"driftEvents\": 0, \"recoveriesAdopted\": 0, \"recoveriesUnknown\": 0, \"lastTransitionMs\": null, \"maxTransitionMs\": null, \"lastOutcome\": null, \"targets\": {} } Under targets , each target carries retry, fallback, confirmation-latency, failure, manual-override and availability evidence. Its lastConfirmationMs is how long after the transition started the target first reported ready; its refreshes leave it, and the next transition times it again."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Operational objective",
  "description": "The contract keeps a bounded window of transition outcomes and publishes the success rate and the p50 and p95 ",
  "url": "contract-theatre-mqtt.html#slo",
  "text": "The contract keeps a bounded window of transition outcomes and publishes the success rate and the p50 and p95 transition latency on <base>/slo , with a status and a reason . A ready outcome whose transition wasn’t timed counts towards the success rate but not the latency, and stays untimed after a restart. An activity recovered from what the devices show (after a restart, or found by a probe) is no transition: nothing was asked of the devices, so it counts towards neither the latency nor the success rate, and its transition topic’s startedAt is null . The controller’s snapshot marks it recovered: true . Objective settings and limits Setting Default Range Latency budget (ms) 60000 1000 to 3600000 Success objective (%) 95 50 to 100 SLO window 20 5 to 100 outcomes Minimum samples 5 1 to the window size Values are rounded to whole numbers, and a value outside its range is clamped to the nearest limit, not refused. Objective status Status Reason When breached transition_failed The phase is failed ; breaches at once. breached transition_timeout A transition in progress has run past the latency budget; breaches at once. learning minimum_samples Otherwise, until the window holds the minimum samples. breached success_objective With enough samples, the success rate is below the objective. breached latency_budget With enough samples, p95 latency is above the budget. at_risk error_budget_consumed or latency_headroom Success rate below 100%, or p95 latency at 80% of the budget or more. healthy objectives_met Otherwise, with enough samples. Expected waiting_for_source and physical manual ownership do not create false operational failures."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Observation time and clock skew",
  "description": "Each target report the activity controller receives ( msg.theatre with kind: \"target_state\" ) must carry an IS",
  "url": "contract-theatre-mqtt.html#observations",
  "text": "Each target report the activity controller receives ( msg.theatre with kind: \"target_state\" ) must carry an ISO observedAt , and only reports for the current generation count; others are ignored as stale-generation . A report time more than one second ahead of Node-RED's clock is treated as observed on receipt and traced as clock-skew , so one device with a wrong clock cannot hold back later reports. A report older than the target's latest one is ignored as out-of-order , so older evidence never overwrites newer evidence."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Manual ownership",
  "description": "Unsolicited display, AVR, source and backlighting changes latch manual ownership instead of issuing corrective",
  "url": "contract-theatre-mqtt.html#manual",
  "text": "Unsolicited display, AVR, source and backlighting changes latch manual ownership instead of issuing corrective commands. A newer explicit activity request resumes automation. A target controller that starts with nothing saved (a redeploy or restart without a context store) takes the activity's wanted values from the activity controller's next refresh and only reads its device: it reports ready when the device already matches, and a manual override with reason adopted-mismatch when it doesn't, sending no command until the next request."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Recovery",
  "description": "After a redeploy or restart with nothing saved, msg.theatre = {kind: \"startup\"} puts the activity controller i",
  "url": "contract-theatre-mqtt.html#recovery",
  "text": "After a redeploy or restart with nothing saved, msg.theatre = {kind: \"startup\"} puts the activity controller in recovering and asks each target what its device shows. When display, AVR, source and backlighting have all answered, or the refreshes run out (about 1.5 freshness windows), it adopts the one activity that matches what answered, as long as the display and AVR are among them, and commands nothing ( recovery_adopted ). A source the activity marks optional isn’t compared, so off is recovered with a media player left awake. A target that didn’t answer is unobserved until it reports. No match, more than one, or a silent display or AVR leaves the activity unknown and the phase idle ( recovery_unknown ), so a redeploy never switches a running activity off. After a cold start The activity controller asks every target what its device shows and adopts the one activity that matches, if any, without commanding anything; the contract then publishes it as for any ready activity. After recovery_unknown , while it is unknown, <base>/phase shows idle (the controller isn't working on anything) and <base>/current shows unknown until the next request, even if something is playing."
 },
 {
  "title": "Theatre MQTT contract",
  "section": "Home Assistant entities",
  "description": "With Home Assistant discovery on, the contract announces these entities under the discovery prefix once the fl",
  "url": "contract-theatre-mqtt.html#home-assistant",
  "text": "With Home Assistant discovery on, the contract announces these entities under the discovery prefix once the flows start, before online , and again at a startup event; switched off, the next startup event clears them. They read the topics above and follow <base>/availability . Home Assistant is an optional panel, never the device path. See Home Assistant . Home Assistant entities Entity Component Reads or writes Requested activity select Sends requests; shows the desired activity. Current activity sensor <base>/current Phase sensor <base>/phase , with the transition details as attributes. Readiness sensor <base>/readiness Failure sensor <base>/failure Transition latency sensor <base>/metrics Operational SLO sensor <base>/slo Operational SLO breach binary_sensor <base>/slo/breach : the actionable problem sensor. Display health, Avr health, Source health, Lighting health, Backlighting health sensor <base>/health/<target> The device is named <Display name> Theatre Controller ."
 },
 {
  "title": "Readings contract",
  "description": "How a sensor’s reading travels between nodes: the {source, payload} message the package’s sensor readings already use, with the value’s unit as a code, when it was observed, and the device’s availability.",
  "url": "contract-readings.html",
  "text": "How a sensor’s reading travels between nodes: the {source, payload} message the package’s sensor readings already use, with the value’s unit as a code, when it was observed, and the device’s availability."
 },
 {
  "title": "Readings contract",
  "section": "One shape for a sensor’s reading.",
  "description": "A device node that reads a sensor sends each reading as a message whose source says what is measured and whose",
  "url": "contract-readings.html#summary",
  "text": "A device node that reads a sensor sends each reading as a message whose source says what is measured and whose payload is the value. The motion, presence, illuminance, contact and leak readings already travel this way. The contract adds what a consumer needs to trust a value, as fields beside them, so a consumer that reads only source and payload keeps working."
 },
 {
  "title": "Readings contract",
  "section": "A value",
  "description": "msg · a temperature reading { source: \"temperature\", payload: 50.6, unit: \"celsius\", observedAt: \"2026-12-20T1",
  "url": "contract-readings.html#value",
  "text": "msg · a temperature reading { source: \"temperature\", payload: 50.6, unit: \"celsius\", observedAt: \"2026-12-20T12:00:00.000Z\" } Fields of a value Field Meaning source What is measured. Each scalar source has a default unit. payload The value, a number, in unit . unit Its unit, as a code from the table below (not its label): any unit of the source’s quantity, such as celsius or fahrenheit for a temperature. A reading without one is in its source’s default. A consumer that needs one unit converts; a unit of another quantity is refused. observedAt When the device took the reading (ISO): its own time where it says one, such as Zigbee2MQTT’s last_seen , else when the device node got it. A consumer judges how fresh a reading is from this, against its own start or a maximum age. A reading without one, the older shape, is taken as observed when it arrives. Unit codes unit Label Quantity celsius °C temperature fahrenheit °F temperature percent % ratio lux lx illuminance watt W power ppm ppm volume-fraction ppb ppb volume-fraction microgram-per-cubic-metre µg/m³ mass-concentration score /100 index Scalar sources and their default units source Default unit temperature celsius humidity percent co2 ppm voc ppb pm25 microgram-per-cubic-metre air-quality-score score Messages carry the code; its label is shown from this table, not sent in each message. Between celsius and fahrenheit, and between ppm and ppb, there is one shared conversion ( convertUnit in lib/readings.ts), rounded to two decimal places. Humidity, moisture, rain and the like join this table with their units as nodes read them. Categorical readings ( contact , leak , motion , presence ) keep their payloads and have no unit; they can carry observedAt the same way."
 },
 {
  "title": "Readings contract",
  "section": "Availability",
  "description": "msg · the device can’t be read {source: \"temperature\", payload: null, available: false, observedAt: \"2026-12-2",
  "url": "contract-readings.html#availability",
  "text": "msg · the device can’t be read {source: \"temperature\", payload: null, available: false, observedAt: \"2026-12-20T12:05:00.000Z\"} available: false says the device can’t be read now; its payload is null , so a consumer that only checks for a number ignores it. A consumer drops its last value then: one from before isn’t current when the device comes back. available: true says it can be read again; the next value follows. A value implies the device is available."
 },
 {
  "title": "Readings contract",
  "section": "Taking a reading",
  "description": "Refuse what isn’t one, visibly. Another source, a payload that isn’t a number, or a unit of another quantity: ",
  "url": "contract-readings.html#consumers",
  "text": "Refuse what isn’t one, visibly. Another source, a payload that isn’t a number, or a unit of another quantity: the consumer says so on its status, with a warning once per deploy. Convert, don’t refuse, another unit of the same quantity. A consumer that keeps one unit converts a reading in another (a temperature in fahrenheit, kept in celsius). Accept the older shape. {source, payload} alone is still a reading, observed when it arrives. Judge freshness by the time. Use observedAt as the reading’s time: compare it with the consumer’s own start, or a maximum age, and show how old it is. Don’t take a replay for a reading. Device nodes don’t pass a retained or replayed message on as a reading: it is from before, and the device’s next reading follows. The Shelly Gen1 temperature and Awair Element nodes send readings this way. A temperature reading is taken by: the hot water node, as its cylinder’s temperature; the heating node, as an independent room temperature, ignoring a device’s other measurements quietly; the cover comfort policy, as a room or outdoor temperature (its sources room-temperature and outdoor-temperature )."
 },
 {
  "title": "Readings contract",
  "section": "Why this shape",
  "description": "The package’s device-owner readings use {kind: \"observed\", …, observedAt} under a key of their own, for a node",
  "url": "contract-readings.html#why",
  "text": "The package’s device-owner readings use {kind: \"observed\", …, observedAt} under a key of their own, for a node that owns one device. Sensor readings feed policies that already take {source, payload} ; extending that shape with fields keeps every existing producer and consumer working. The two may converge in a later major version."
 },
 {
  "title": "Heating request contract",
  "description": "How a heating or hot water node asks a receiver for a mode, a setpoint or a boost, and how the receiver’s device node answers: neutral messages, so another receiver’s device node can take the same requests.",
  "url": "contract-heating-requests.html",
  "text": "How a heating or hot water node asks a receiver for a mode, a setpoint or a boost, and how the receiver’s device node answers: neutral messages, so another receiver’s device node can take the same requests."
 },
 {
  "title": "Heating request contract",
  "section": "Ask in neutral words; the device node translates.",
  "description": "The heating and hot water nodes, or a flow, ask a receiver for something with a request . A device node that c",
  "url": "contract-heating-requests.html#summary",
  "text": "The heating and hot water nodes, or a flow, ask a receiver for something with a request . A device node that commands a receiver takes it, translates it into its own device’s commands, confirms it from what it reads back, and answers with results on the channel’s output, beside its readings. The zigbee2mqtt heating node is one. The generic nodes know only this contract, so a device node for another receiver needs only to take the same requests and send the same results."
 },
 {
  "title": "Heating request contract",
  "section": "A request",
  "description": "msg.heating · a request { kind: \"request\", channel: \"heat\", id: \"a1b2-1766404800000\", generation: 176640480000",
  "url": "contract-heating-requests.html#request",
  "text": "msg.heating · a request { kind: \"request\", channel: \"heat\", id: \"a1b2-1766404800000\", generation: 1766404800000, boost: {minutes: 30} } Fields of a request Field Meaning channel heat (the heating) or water (the hot water). id The request’s own name, text: its results carry it. generation A whole number, 1 or more, ordering a channel’s requests: a newer one supersedes the request in hand; an older one, or another ask with the same generation, is refused; the same request again is a repeat, ignored. The heating and hot water nodes use the time in milliseconds, or one more than their last, whichever is greater. origin Who asked: control (a Home Assistant control), hygiene or frost (a policy), node (the heating node itself, ending its own boost or hold the receiver didn’t keep, with the reason setpoint-not-kept ), or flow (anything else wired in; a request without one is a flow’s, and an unknown one is taken as a flow’s and traced, never refused). reason Optional: why, in words, such as a policy’s below 7°C frost floor . One ask mode : auto (the receiver’s own schedule), heat (on, held) or off ; on the heat channel, heat may carry setpointC . setpointC : 5 to 32 °C, in half degrees (the heat channel only). boost: {minutes, setpointC} : 1 to 360 minutes, the setpoint optional and on the heat channel only. hold: {setpointC, until} : aim for this target until this time (ISO), then return to normal; the heat channel only. An override, kept neutral: the heating node asks for one when its Target is changed on auto. endBoost: true : back to what it did before the boost. A request that doesn’t fit this shape is refused: nothing is sent to the receiver, the device node says so on its status with a warning once per deploy, and a refused result goes back when its channel can be read."
 },
 {
  "title": "Heating request contract",
  "section": "A result",
  "description": "msg.heating · a result { kind: \"result\", channel: \"heat\", id: \"a1b2-1766404800000\", generation: 1766404800000,",
  "url": "contract-heating-requests.html#result",
  "text": "msg.heating · a result { kind: \"result\", channel: \"heat\", id: \"a1b2-1766404800000\", generation: 1766404800000, request: \"boost 30 min\", outcome: \"confirmed\", reason: null, attempt: 1, observed: {mode: \"emergency_heating\", hold: true, holdDurationMin: null, setpointC: 21, targetOff: false, displayMode: \"heat\", boost: true, boostMinutesLeft: null}, observedAt: \"2026-12-22T12:00:10.000Z\" } Outcomes Outcome Meaning sent Sent to the receiver; not yet confirmed. retry Not confirmed in time: sent again ( attempt says which). confirmed Read back from the receiver as asked, from a reading taken after the request: never a cached state. failed Not confirmed after its last attempt; reason says why, such as a read-back that differs, or none at all. superseded A newer request for the channel replaced it. refused Not carried out; reason says why. Nothing was sent. A result carries its request’s origin , its reason as requestReason (a result’s own reason says why it failed or was refused), and ask , what kind it was: mode , setpoint , boost , hold or endBoost . So a result says what it answers, whoever reads it. request says what was asked in words, for a status. observed is the channel as last read back, with a confirmed or failed result (else null ): fields a receiver doesn’t report are null , never assumed. The heating and hot water nodes show the last result on their status, whoever sent the request."
 },
 {
  "title": "Heating request contract",
  "section": "A channel’s target: a setpoint, or off",
  "description": "A device node’s readings say a channel’s target in neutral words: setpointC , the temperature it heats to, or,",
  "url": "contract-heating-requests.html#target",
  "text": "A device node’s readings say a channel’s target in neutral words: setpointC , the temperature it heats to, or, when it holds none, setpointC: null with targetOff: true (as in a schedule’s off period); targetOff is false beside a setpoint, and null while unknown. Its schedule reading says the same of the step now and the next: currentSetpointC and currentOff , nextSetpointC and nextOff , with nextChangeAt when it changes. A result’s observed carries setpointC and targetOff too. Why a flag, not a number: a receiver may mark off with a setpoint it can’t be set to (one reports 1 °C), and that is its own way of saying it, not a temperature. Carried as a number, every consumer would have to know each receiver’s value; as targetOff , none does, and a Home Assistant control is never shown a value it couldn’t set. The device node translates."
 },
 {
  "title": "Heating request contract",
  "section": "A channel’s week",
  "description": "A device node’s schedule reading carries the channel’s whole 7-day schedule as week , read-only, in neutral wo",
  "url": "contract-heating-requests.html#week",
  "text": "A device node’s schedule reading carries the channel’s whole 7-day schedule as week , read-only, in neutral words, and the heating and hot water nodes publish it as is. source says whose plan it is: receiver (the receiver’s own schedule) or, later, node (a plan kept in Node-RED), the same shape either way. days has all seven, Monday first, each with its steps : a step lasts until the next, and every day’s first is \"00:00\" , carried over from the day before, so a consumer never works out midnight. A step is {from, setpointC, off} : an off period is off: true with setpointC: null , never a receiver’s own 1 °C; a step that is on with no setpoint of its own (hot water, whose receiver’s setpoint is fixed) has setpointC: null and off: false . readAt is when the schedule was last read. Until every day has been read, week is null , never an empty week. JSON · a week {\"source\": \"receiver\", \"days\": [ {\"day\": \"monday\", \"steps\": [ {\"from\": \"00:00\", \"setpointC\": null, \"off\": true}, {\"from\": \"06:30\", \"setpointC\": 20, \"off\": false}, {\"from\": \"22:30\", \"setpointC\": null, \"off\": true}]}, …six more days, tuesday to sunday…], \"readAt\": \"2026-12-24T11:59:00.000Z\"}"
 },
 {
  "title": "Heating request contract",
  "section": "A policy’s decision",
  "description": "The heating and hot water nodes say each change of a policy’s state on their first output, beside their readin",
  "url": "contract-heating-requests.html#policy-event",
  "text": "The heating and hot water nodes say each change of a policy’s state on their first output, beside their readings, dry run’s decisions included, so a week in dry run can be read back: msg.heating · a policy’s decision {kind: \"policy\", policy: \"frost\", channel: \"heat\", from: \"ok\", to: \"would boost\", reason: \"dry run: would boost heating to 8°C for 60 min (6.4°C from the room sensor, below 7°C)\", at: \"2026-12-23T03:00:00.000Z\"} Once per change, never repeated: from is null for the first after a deploy. msg.payload is to ."
 },
 {
  "title": "Heating request contract",
  "section": "For a device node",
  "description": "A hold, as the receiver can : carry it out in whatever way the receiver has; refuse one it can’t, saying why. ",
  "url": "contract-heating-requests.html#device-node",
  "text": "A hold, as the receiver can : carry it out in whatever way the receiver has; refuse one it can’t, saying why. The zigbee2mqtt heating node does it as a boost to until , to the minute, at most 360 minutes, and refuses one already past or further off; its receiver may still end it at its own next schedule change. Translate, don’t extend : take these requests as they are, and keep the device’s own words (its properties, its mode names) inside the device node. Confirm from a fresh reading : only a reading taken after the request counts, through the shared request loop ( lib/request-core.ts ): read back, retry a bounded number of times, then fail visibly. Read-only without a request : a device node sends nothing to the receiver but in answer to a request."
 },
 {
  "title": "Contract examples",
  "description": "Executable, transport-neutral examples of state, intent and evidence across component boundaries.",
  "url": "contract-examples.html",
  "text": "Seven deterministic examples call the same pure reducers used by the Node-RED adapters. Synthetic configuration keeps transport ownership visible."
 },
 {
  "title": "Contract examples",
  "section": "Contract examples",
  "description": "Each example declares configuration, applies deterministic inputs, asserts one consumer-visible invariant and ",
  "url": "contract-examples.html#examples",
  "text": "Each example declares configuration, applies deterministic inputs, asserts one consumer-visible invariant and returns its commands or outputs as JSON. Occupancy fusion Sensor policy Motion establishes occupancy. Optional presence can hold it after motion clears, but cannot establish it alone. Contract presence:on → no output motion:on → occupied:true motion:off → held presence:off → occupied:false Open executable example → Occupancy to lighting intent Motion policy Dark, enabled occupancy produces semantic intent; it does not publish a device command. Contract { occupied: true, trigger: \"motion\" } → { kind: \"intent\", state: \"ON\", targets: [\"ceiling\", \"worktop\"] } Open executable example → Explicit manual brightness Switch policy A classified double action becomes one full-brightness intent with manual ownership. Contract { action: \"double\" } → { state: \"ON\", manual: true, values: { brightnessPct: 100 } } Open executable example → Room lighting boundary Command owner The room controller turns semantic lighting intent into a neutral command for each light, recording its policy source; the light’s adapter turns that into the device’s own message. Contract { kind: \"intent\", state: \"ON\", source: \"motion\" } → { light: { kind: \"command\", target: \"ceiling\", state: \"ON\", source: \"motion\" } } → zigbee2mqtt light { topic: \"demo/ceiling/set\" } Open executable example → Media-source evidence Readiness policy Command success enters confirmation. Fresh active-application evidence is what satisfies application readiness. Contract activate → command_result:ok → confirming observed:{ active, application, paused } → ready Open executable example → Bounded receiver volume Command ownership Rapid relative requests accumulate against one target. Fresh confirmation releases ownership so later external adjustment becomes the baseline. Contract relative:+1 → volume −49 dB relative:+1 → volume −48 dB observed −48 dB → ready · released observed −52 dB → the external baseline Open executable example → Theatre activity Coordination One activity request fans out semantic target intents and reaches ready only from fresh mandatory evidence. Contract movie_night request → display · receiver · source · lighting · backlighting → fresh target evidence → { phase: \"ready\", availability: \"available\" } Open executable example →"
 },
 {
  "title": "Contract examples",
  "section": "Run the contracts",
  "description": "The aggregate command compiles the package, executes all seven examples and fails if an asserted invariant cha",
  "url": "contract-examples.html#run",
  "text": "The aggregate command compiles the package, executes all seven examples and fails if an asserted invariant changes. Terminal npm ci npm run examples"
 },
 {
  "title": "Contract examples",
  "section": "What the examples preserve",
  "description": "Policy before transport Sensor and user events become semantic outcomes before a target owner selects a protoc",
  "url": "contract-examples.html#preserve",
  "text": "Policy before transport Sensor and user events become semantic outcomes before a target owner selects a protocol. Evidence before ready Command acceptance never substitutes for a fresh observation of the required state. Finite state Timers, retries, generations and traces remain bounded and stale work stays inert. Privacy boundary Every identifier, topic, profile, timestamp and coordinate in these examples is synthetic. The examples contain no device inventory, addresses, credentials, entity identifiers, flow exports or operational records."
 },
 {
  "title": "Releases and upgrading",
  "description": "Supported versions, version numbering, and what to do when upgrading to each major version.",
  "url": "releases.html",
  "text": "Which Node-RED and Node.js versions the package needs, how its versions are numbered, and what each major version changes and asks of you. The GitHub release notes have the detail of every release."
 },
 {
  "title": "Releases and upgrading",
  "section": "Supported versions",
  "description": "The package needs Node-RED 5.0.0 or newer, and Node.js 22.9 or newer, as Node-RED 5 does. Releases 6.0.0 to 6.",
  "url": "releases.html#supported",
  "text": "The package needs Node-RED 5.0.0 or newer, and Node.js 22.9 or newer, as Node-RED 5 does. Releases 6.0.0 to 6.3.0 asked for Node.js 24. Supported versions Package Node-RED Node.js 8.x 5.0.0 or newer 22.9 or newer 7.x 5.0.0 or newer 22.9 or newer 6.x 5.0.0 or newer 22.9 or newer (6.0.0 to 6.3.0: 24 or newer) 5.x 5.0.0 or newer 22.9 or newer Node-RED 5 itself runs on Node.js 22.9 or newer, and so does the package again after 6.3.0. Check your Node.js version before you update the package."
 },
 {
  "title": "Releases and upgrading",
  "section": "How versions are numbered",
  "description": "Major: the first number Everything a flow, a saved node or an installation must act on: for example, raising t",
  "url": "releases.html#numbering",
  "text": "Major: the first number Everything a flow, a saved node or an installation must act on: for example, raising the Node.js version the package needs, or removing old units or setting names. Minor: the second number New nodes and features. Patch: the third number Fixes. An old form, such as an old unit or setting name, keeps working through the rest of its major series, with a warning in the log where it can. It is removed in the next major version. This page has a section for each major version; minor and patch releases are described in the GitHub release notes ."
 },
 {
  "title": "Releases and upgrading",
  "section": "How to upgrade",
  "description": "Read before you update. Read the section below for each major version you cross, the supported versions , and ",
  "url": "releases.html#upgrade",
  "text": "Read before you update. Read the section below for each major version you cross, the supported versions , and the GitHub release notes for the releases in between. Update the package. In Node-RED, open Manage palette and update @avantics/node-red-home-automation there. Or, from your Node-RED user directory, install the version you want and restart Node-RED. Pin the version you use. Name the exact version, so a later install doesn’t move you on before you have read its notes. Check your flows. Open and save the nodes the notes mention, and look for nodes marked invalid and warnings in the log. Terminal · from your Node-RED user directory npm install @avantics/node-red-home-automation@<version> Each GitHub Release also attaches the package tarball and its SHA-256 checksum, which Manage palette → Install → Upload module accepts."
 },
 {
  "title": "Releases and upgrading",
  "section": "Version 8",
  "description": "8.2.1: hot water boosts of 60 minutes, schedules read, and a requestId on every control Added: a requestId on ",
  "url": "releases.html#v8",
  "text": "8.2.1: hot water boosts of 60 minutes, schedules read, and a requestId on every control Added: a requestId on every control. Mode, Target, End boost and hot water’s Boost take JSON with an optional \"requestId\" beside their plain forms, which work as before ( {\"mode\": \"heat\", \"requestId\": \"…\"} , {\"target\": 21.5, \"requestId\": \"…\"} , {\"minutes\": 60, \"requestId\": \"…\"} , {\"requestId\": \"…\"} ), echoed on Last request, so a card waits for each control’s own answer. A Target change in auto keeps its id through the hold it becomes. Narrowed again in 8.2.1: hot water boosts are exactly 60 minutes. 8.2 took any hot water boost of 60 minutes or more. Boosts of 90 and 120 minutes were then seen running for 60, while the node said 90 and 120. A hot water boost of any length but 60 is now refused, with the reason this receiver boosts hot water for exactly 60 minutes , shown on the hot water node’s status and its Last request. Use Boost 60 min , or send 60 to home/<area>/hot-water/boost/set . The heating’s boosts are unchanged. Fixed: ending a boost that started from manual heat set by a request (Mode heat, say) went back to the schedule: the node kept its mode before the boost only from the receiver’s own reports, and the receiver says nothing more once a request is confirmed. Now a confirmed request sets it, so ending the boost goes back to heat at its setpoint. Fixed: the zigbee2mqtt heating node reads each channel’s weekly schedule itself (a /get , never a write): on start when a week is incomplete, and daily, so a week no longer stays blank for good after a context loss or on a new install. Fixed: a boost or hold whose minutes left read back other than those asked (more than 2 minutes off) is no longer confirmed: it fails with duration-differs , so a result never says a length the receiver doesn’t run. 8.2: each channel’s week, boosts that hold, and each request’s outcome Schedule: the heating and hot water nodes publish each channel’s 7-day schedule, read-only, as retained JSON on home/<area>/heating/schedule/state and home/<area>/hot-water/schedule/state : {source, days, readAt} , Monday first, every day from 00:00 carried over from the day before, an off period off with no setpoint. In Home Assistant, a Schedule timestamp sensor with the week as its attributes, always announced, blank until read: a card can draw the week from the node, never reading the receiver. New entities: sensor.<area>_heating_schedule and sensor.<area>_hot_water_schedule . Added: Last request. The heating and hot water nodes publish each channel’s last request and its outcome as retained JSON on home/<area>/heating/request/state and home/<area>/hot-water/request/state , refused controls included, so a card waits for its own answer: send \"requestId\" with a heating boost and watch for it with confirmed , failed or refused , within 90 s. In Home Assistant, a Last request sensor: sensor.<area>_heating_last_request and sensor.<area>_hot_water_last_request . Fixed (regression in 8.1.0): a heating boost or hold to a half-degree setpoint (21.5 °C, say) was dropped by the receiver to its base within about 5 s and heated nothing, while the node showed it confirmed. 8.1.0 wrote the setpoint before the duration; 8.2 restores the 8.0 order (mode, hold, duration, then setpoint), with which the same boost holds and heats, and such a boost is now confirmed only once its setpoint holds. Narrowed in 8.2: hot water boosts are 60 minutes at least. A hot water boost under 60 minutes is now refused, with the reason this receiver boosts hot water for 60 minutes at least , shown on the hot water node’s status. The receiver was seen carrying out 60 minutes whatever was written, so a 30-minute boost was never one. The hot water Boost 30 min button is removed ( button.<area>_hot_water_boost_30 ), and the node clears it from Home Assistant itself. Use Boost 60 min , or send 60 or more to home/<area>/hot-water/boost/set . The heating’s boosts are unchanged. Fixed: a heating boost or hold is confirmed only once the receiver has held its setpoint for 10 s. A receiver of this kind was seen taking a boost’s setpoint and going back to its schedule’s 1 °C off about 5 s later, mode and minutes kept: the boost heated nothing, but was shown as confirmed and running. Now it fails ( setpoint-not-kept ), and the heating node ends its own boost or hold that the receiver didn’t keep, once, with a request of its own ( origin node ), even in dry run, since it only stops a boost that does nothing: one that fails so, or, confirmed, goes back to the schedule’s off. A temperature a person changes during it, on the wall thermostat, is theirs: shown as read, never ended. Until it’s ended, Override is unknown with no target. A boost made on the receiver is reported as read. 8.1: boost with a temperature, and one Override state Breaking in 8.1: heating boosts say their temperature. A heating boost is JSON on home/<area>/heating/boost/set : {\"minutes\": 30, \"setpointC\": 22} , minutes 1 to 360 and the setpoint 5 to 32 °C in half degrees. A bare number such as 30 is refused, with a warning and a note on the node’s status. The heating’s Boost 30 min and Boost 60 min buttons are removed ( button.<area>_heating_boost_30 and button.<area>_heating_boost_60 ), and the node clears them from Home Assistant itself: a dashboard card or script that pressed them sends the JSON instead. Hot water’s Boost buttons stay. No entity is renamed. Heating boost with temperature and duration: boost/set takes {\"minutes\", \"setpointC\"} , both needed, so a dashboard or integration boosts to a stated temperature for a stated time. Heat target is now only what Heat heats to. Override: one published state for the heating and hot water nodes, so every client reads it rather than working it out: an Override sensor ( schedule , manual , hold , boost , off or unknown ; hot water has no hold ), with target_c and ends_at attributes, and an Override ends timestamp sensor, always announced. A hold made on the receiver itself reads as a hold. The Boost binary sensor is on only for a real boost, not for a hold the node asked for. New entities: sensor.<area>_heating_override , sensor.<area>_heating_override_ends , sensor.<area>_hot_water_override and sensor.<area>_hot_water_override_ends . Room temperature and Calling for heat: the heating node publishes the Room temperature it goes by (the independent room sensor’s while current, else the receiver’s), and both nodes a Calling for heat binary sensor from the receiver’s running, each blank while unknown or while reporting is a problem, always announced: a thermostat card can be drawn from the nodes’ own entities. New entities: sensor.<area>_heating_room_temperature , binary_sensor.<area>_heating_calling and binary_sensor.<area>_hot_water_calling . Write order: the zigbee2mqtt heating node writes a boost’s or hold’s duration last, after its setpoint. This was wrong: with it, the receiver dropped a half-degree boost setpoint. 8.2 restores the 8.0 order (see above). Refusals: a refused heating or hot water control warns once per deploy for each control, so one refusal never hides another. 8.0: heating control, and the 7.x compatibility removed Breaking: 8.0 removes the compatibility 7.x kept for older flows. Older node names, the old publishing settings, a room’s pre-6.0 settings, light values in Zigbee2MQTT’s units, Denon text and 0–98 volumes, the display’s own device hosts and projector toggles, backlighting device messages, and the policies’ old inputs are no longer read. Each is refused visibly, or makes the node an invalid configuration naming what to do. Change your flows on 7.x first: Upgrade to 8.0 has a step for each. Changed (breaking): two heating node entities in Home Assistant change, with no alias for the old ones. Setpoint (from 7.9) is now Target , a new entity ( number.<area>_heating_target ), and Scheduled setpoint (from 7.8) is removed: the Target shows the schedule’s step on auto. The node clears their old entries from Home Assistant itself; dashboard cards and automations that name them stop working until changed. See When you upgrade from 7.x . Before upgrading, follow Upgrade to 8.0 . Heating Target: the heating node’s Setpoint control becomes one thermostat-style Target : what the heating aims for now, by mode (on auto the schedule’s current step, in heat the receiver’s setpoint, in a boost or hold its setpoint, off blank), never a device’s own value. Changing it on auto asks for a neutral hold until the schedule’s next change, which the zigbee2mqtt heating node sets as a boost to then; in heat, heat at it. A new Heat target setting (20.5 °C unless changed) is what Heat and Boost heat to with no current target. The zigbee2mqtt heating node says the receiver’s 1 °C off period as a neutral target off ( targetOff ), in its readings and schedule, so the Target is blank then and the status says off by schedule . Fixed (safety): a boost or hold is never sent into a heating or hot water channel that’s off, where on this kind of receiver it was seen never to end. The zigbee2mqtt heating node refuses one, the Boost buttons are refused while off, and hygiene asks nothing then, saying hot water off . Fixed (safety): frost protection never lowers the receiver’s target: it asks nothing while the receiver already heats or aims a degree above the floor or more, where its boost to the floor + 1 used to cut a higher target. It waits 10 minutes after anyone else’s request rather than asking again at once. With the heating off it keeps the floor by asking for heat at a degree above it, then off again once there, unless a person changed the mode meanwhile. Fixed: a heating request restored after a restart whose deadline passed while Node-RED was down is dropped with a failed result, never sent late; a hold or boost sent again has its minutes worked out from its end; a hold is confirmed only once its setpoint reads back; and the Target shows a receiver’s off as blank during a boost, not the setpoint that was asked for. Fixed: the hygiene policy boosts only with a current cylinder probe reading (else no reading ), and after 2 windows in a row ending without reaching Hygiene at it stops and says to check the probe and the cylinder thermostat, rather than boosting every night. Frost protection doesn’t act on a room sensor reading more than 2 hours old, even with Stale after 0. A Target change on auto holds to the schedule’s next change or 6 hours, whichever comes first, rather than being refused. Heating history: every heating request says who asked ( origin : a control, the hygiene or frost policy, or a flow) and why ( reason ), and its results carry both, with the kind of ask; the heating and hot water nodes say each change of a policy’s state as an event, dry run’s included. The InfluxDB example stores them as heating_command and heating_policy points, and its guide gains queries for a command timeline, failed commands, hygiene runs, frost activations and dry-run decisions. Fixed (safety): frost protection restores off only while the receiver still shows its own override, so a person’s own heat or boost is never switched off; a policy’s request with no result in 10 minutes counts as failed, so a policy never stalls; no boost or hold is sent before a channel’s mode is known; frost keeps its override of off across a redeploy, and says so if restoring off fails. When you upgrade from 7.x Setpoint is now Target. In dashboard cards and automations, replace the heating node’s Setpoint number with its Target number. Setting it now asks by mode: on auto it holds the new target until the schedule’s next change, rather than setting a value the node kept for Heat and Boost. The editor’s Heat target setting (20.5 °C unless changed) is what Heat heats to when there’s no current target (in 8.0, Boost too; from 8.1 a heating boost says its own temperature). Scheduled setpoint is removed. Use the Target , which is the schedule’s current step while the receiver is on auto (blank in an off period), and Next schedule change , which is unchanged."
 },
 {
  "title": "Releases and upgrading",
  "section": "Version 7",
  "description": "7.10: hygiene and frost policies Nothing to migrate from 7.9. The new policies are off until their settings ar",
  "url": "releases.html#v7",
  "text": "7.10: hygiene and frost policies Nothing to migrate from 7.9. The new policies are off until their settings are filled in, and in dry run until that is turned off. Heating policies: the hot water node can heat the cylinder for hygiene, every so many days in a window you set (such as overnight), boosting until its probe reads Hygiene at and renewing a boost the receiver cuts short, at most 4 times a window; the heating node can keep the house above a frost floor, boosting to a degree above it from the room sensor’s or the receiver’s temperature, and says so when the receiver doesn’t heat. Both are off until set, start in dry run (saying what they would ask for), ask only through the heating request contract, and show in Home Assistant as Hygiene due, Hygiene policy and Frost protection. Hygiene ends its boost: once the probe reads Hygiene at during the hygiene policy’s own boost, it ends that boost, so the hot water goes back to its schedule; a boost it didn’t start is never ended. Fixed: a heating request for auto, the receiver’s own schedule, now sets the receiver to heat with its hold off, which follows the schedule, and is confirmed only by that; the receiver’s own auto mode was seen not to follow it. Ending a boost goes back to the schedule when the boost started from it. 7.9: heating controls through Node-RED Nothing to migrate from 7.8. The heating and hot water nodes gain a second output, for their controls’ requests; it sends nothing until a Home Assistant control is used. Heating controls through Node-RED: the zigbee2mqtt heating node takes requests on its input (a mode, a setpoint, a boost or ending one) and sets the receiver with one Zigbee2MQTT setting each, confirmed only from a fresh read-back, sent again a bounded number of times, and otherwise failed visibly; with no request it only reads. The heating and hot water nodes add Home Assistant controls, always announced: Mode, Setpoint (heating), Boost 30 and 60 min and End boost. Each press is a request on their new second output, for the zigbee2mqtt heating node, and its result shows on their status. Wire it, then disable or hide the receiver’s own Zigbee2MQTT climate entities in Home Assistant, so only one path commands the receiver. Nothing decides on its own yet. 7.8: heating and hot water figures, air quality Nothing to migrate from 7.7. Every new setting that changes what a node reports is empty by default, so nothing new is reported until it is set. Heating room temperature (7.8.1): the heating node takes an independent room temperature from any device node’s temperature reading (°F converted), kept apart from the receiver’s, ignoring a multi-measurement device’s other readings quietly. Its warm-up rate is learned from it once wired; Room temperature frozen stays on the receiver’s temperature. Nothing new in Home Assistant. Unwired, nothing changes. Fixed (7.8.1): the Shelly Gen1 temperature node takes a custom MQTT id with several levels (such as house/boiler/probe , topics shellies/house/boiler/probe/… ), as a Gen1 device allows; ids with a wildcard, a space or an empty level are still refused. Heating rates and the schedule: the heating node learns its warm-up rate (°C/h) from real runs, and shows the receiver’s scheduled setpoint and next change, as the zigbee2mqtt heating node now works them out from the receiver’s weekly schedule and sends them as a neutral schedule reading. The hot water node gives the last hygiene heat (with a new Hygiene at setting, no default), the hours since, the cylinder’s cool-down rate (water drawn left out) and its minimum and maximum today. All read-only, kept across restarts, and in Home Assistant, blank until known. Heating figures: the heating node says when its room temperature is frozen: the receiver reporting while its room temperature hasn’t moved by 0.1 °C for a new Frozen after time (no default; empty is off), with Room temperature frozen and Room temperature last changed in Home Assistant. Both nodes count their on-time today and over 7 days and their cycles today, across midnight and clock changes, with gaps unknown rather than on or off, and give Home Assistant a sensor for each. All kept across restarts; all read-only. Awair Element: a new read-only device node reads an Awair Element over its own Local API, with no cloud, and sends its temperature, humidity, CO₂, VOC, PM2.5 and score as readings, at the device’s own time; unavailable, once, when it can’t be read. The readings contract gains the sources and unit codes for them: ppm , ppb , microgram-per-cubic-metre and score . Hot water ready: with a cylinder probe, the hot water node says when the hot water will be ready: ready at or above its new Ready at setting, or an estimate while it heats ( ready in ~25 min ), learned from the cylinder’s own reheats and kept across restarts. Ready at has no default: empty says nothing of readiness, so set it to turn the estimate on; it learns meanwhile. Home Assistant gets Hot water ready at and Hot water ready sensors, blank while Ready at is empty or nothing can be said. It never sends anything to the receiver. Cover comfort temperatures: room and outdoor temperatures honour the readings contract’s unit : fahrenheit is converted, celsius or none is °C, the labels °C and °F are still taken, and any other unit is now refused visibly. Before, a reading in any unit was taken as °C. Fahrenheit: the readings contract gains a fahrenheit unit code (°F) and one shared conversion. The hot water node’s cylinder input takes a fahrenheit reading and converts it, so the cylinder stays in °C; a unit of another quantity is still refused. The Shelly Gen1 temperature node has a Unit setting, celsius by default or fahrenheit, converting the probe’s °C. Home Assistant shows °C sensors in its own unit system, so nothing else needs a unit setting. 7.7: stale reporting, readings and the cylinder probe Nothing to migrate from 7.6. One visible change: a heating or hot water node’s Home Assistant reporting sensor is unknown until the first report, where 7.6 showed OK. Shelly Gen1 temperature: a new read-only device node for a probe on a Shelly Gen1 temperature add-on, by index or hardware ID, sending the readings contract’s temperature in °C and its availability. Wire it into the hot water node for the cylinder’s temperature; the Heating receiver example shows how. Readings contract: a sensor’s reading is written down as one shape, the {source, payload} message the sensor readings already use plus unit as a code ( celsius , from a table of codes with their labels), observedAt (when the device took it, from which freshness is judged) and availability ( available ); see Readings contract . The hot water node’s cylinder input follows it: it takes the reading’s own time, refuses any unit but celsius , and drops the value while the probe is unavailable. Its older input still works. Stale reporting: the heating and hot water nodes’ reporting problem now also turns on once the receiver hasn’t reported for longer than their new Stale after setting (30 minutes by default; 0 never), on their own timer, and off on a fresh report. Before the first report it is unknown ( None in Home Assistant), not a healthy off. The zigbee2mqtt heating node passes on Zigbee2MQTT’s last_seen as lastSeenAt , so a cached state sent again at a Zigbee2MQTT restart refreshes nothing. 7.6: heating history, hold and boost Nothing to migrate from 7.5: everything in 7.6 is new. Cylinder temperature: the hot water node takes a cylinder probe’s temperature on its input ( {source: \"temperature\", payload: °C} or a plain number), passes it on as cylinderTemperatureC with its time, shows it on its status with when it was read, and gives Home Assistant a Cylinder temperature sensor. It is never the receiver’s water temperature. Unwired, nothing changes. Hold, boost and the displayed mode: the zigbee2mqtt heating node also reads a channel’s setpoint hold and its duration, when the receiver exposes them, and its readings add displayMode (auto, heat or off, as the receiver’s own app shows it), boost and boostMinutesLeft ; the raw mode is unchanged. The heating and hot water nodes pass them on, show them on their status, and give Home Assistant read-only Mode, Boost and Boost minutes left sensors. Keep a history in InfluxDB: a new guide and example that write the heating readings, every report and availability to InfluxDB 2 with Node-RED’s own nodes, with Flux queries for Grafana: hours on per day, temperature against setpoint, and the gaps between reports. 7.5: heating and hot water Nothing to migrate from 7.4: everything in 7.5 is new, or a fix. Theatre settles at the wanted state (7.5.1): the AVR controller’s manual override ends when the receiver is back as the request wanted, and it reports ready, as the backlight already did; a change away still holds it. A source an activity marks optional, such as a media player left awake under off, no longer blocks recovering that activity or makes it a manual override: it shows as degraded and is never commanded. The theatre activity controller sends manual_override once, when a target changes to it, rather than on every report, so a flow that recovers on it no longer runs again every few seconds. Heating and hot water: two new read-only nodes, one per channel of the zigbee2mqtt heating node: they pass on its readings, show them on their status, and give Home Assistant when the receiver last reported and a problem sensor that’s on while it’s offline. The zigbee2mqtt heating node now also says when a report changed nothing ( kind: \"reported\" ), so the last report is known. Fixed: a device node added while its Broker is already connected, onto a Zigbee2MQTT topic another of the package’s nodes already follows, missed that topic’s retained message, as Node-RED’s MQTT client doesn’t subscribe again to a topic it holds. So a zigbee2mqtt heating node added next to a network health node never read its receiver, and device nodes didn’t know they were online until availability next changed. The retained message is now passed on to the node added. A topic followed only by an MQTT in node is still missed, as that node misses it too. 7.4: heating receiver Nothing to migrate from 7.3: everything in 7.4 is new, or a fix. zigbee2mqtt heating: a new, read-only device node for a Zigbee2MQTT heating receiver: its heating and hot water channels as neutral readings on two outputs, its availability, and on its status how often it reports. It never changes the receiver’s settings. Alert hub quiet hours take only real clock times (00:00 to 23:59): a bed or wake time such as 24:00 makes no quiet hours, where it was read as one. The house schedule never gives such a time. Alert messages from open too long, appliance finished and leak are capped at 250 characters, as device health’s always were. 7.3: alerts Nothing to migrate from 7.2: everything in 7.3 is new, or a fix. Door and window contacts: the zigbee2mqtt sensor node’s new third output gives a contact sensor’s reading as open, closed or unavailable (Zigbee2MQTT’s own true means closed), for the open too long and cover comfort policies, with no function node. ntfy: a new node that pushes the alert hub’s notifications to phones through ntfy (ntfy.sh or your own server), with priority by severity, one retry, and a failed send said, never silent. Leak: a new alert policy: urgent the moment a leak sensor reads wet, latched until it reads dry and a person clears it. The zigbee2mqtt sensor node’s third output now gives a leak sensor’s reading too (wet, dry or unavailable). Appliance finished: a new alert policy that follows an appliance’s run from its plug’s power, riding over mid-cycle dips, and raises an alert when it has finished (“Dishwasher finished”). Or, for an appliance that reports its own state, from a flow’s running and finished. Open too long: a new alert policy for a door or window left open: raised after its minutes (a fridge door after 10), or at once at bedtime with a house schedule, and cleared when it closes. Nothing refused silently: a Home Assistant set a node can’t use (not ON or OFF , not a time, not a position), a message a scene or the theatre activity controller can’t use, is now said, in a warning once per deploy and a note on the node’s status, where it was only traced or dropped. Nothing else changes. Alert hub: one place for every alert: deduplicated, held through flapping, repeated per severity until acknowledged, and quiet from the house schedule’s bed time to its wake time, with one summary at wake. Its notifications carry ready-made text for any notifier. In Home Assistant, through its Broker: Active alerts and Last alert sensors and an Acknowledge all button. Device health policy: a new node, in a new home alerts palette group, that raises and clears alerts ( msg.alert ) for Zigbee devices offline or low on battery, from the network health node’s readings. What’s already wrong is raised once at first start, and remembered across restarts. zigbee2mqtt network health: a new node that reads every device on a Zigbee2MQTT network, whether it’s online and its battery, and says so as neutral health readings, by listening only: it publishes nothing. The first part of alerts. Time window: start only, and On start: a start-only mode sends one message at each On time and nothing else, for things that are started rather than held (a coffee machine, a watering run); a window’s new On start can send nothing as the flows start, so a restart inside the window doesn’t start anything again. Saved windows are unchanged. Time window at sunrise or sunset: its On and Off can each be sunrise or sunset with an offset in minutes (on at sunset + 20, off at sunrise - 10), from a home location; saved windows keep their clock times. The Christmas lights example now turns on after sunset. 7.2: lights on a timer Nothing to migrate from 7.1: everything in 7.2 is new, or a fix. Time window: a new node that sends on and off at fixed clock times, on chosen days and between chosen dates each year (1 Dec to 6 Jan, say), as true or false or as a scene’s start and end. Local times, through clock changes. A new Christmas lights example uses it. WLED presets: the wled node’s new On preset applies a WLED preset, its colours and effect, each time the light turns on: a Christmas tree’s look, or the TV backlight’s. Empty, it turns on as before. A fix: a cover comfort policy’s reason in Home Assistant no longer sticks at “starting” after a restart; it shows the policy’s latest reason, “off” for one switched off. 7.1: adaptive covers Nothing to migrate from 7.0: everything in 7.1 is new. The cover comfort policy keeps a room cool in summer and warm in winter with one cover: it shades against the sun when the room is hot, opens to it when it’s cold, closes at night, and never asks for less than a safe position while the window is open. Your own move wins until the next morning, evening or bedtime. It starts in a dry run that says what it would do, is kind to battery motors, reads the cover again after a restart before it moves anything, and never raises a closed blind because a window sensor has died. See Keep the house comfortable . The home location configuration node holds where the home is, and works out the sun’s position, sunrise and sunset there from the published solar equations, in UTC. A correction: the covers guide said an automatic request ( respectManual ) waits while a person’s move holds a cover. It is refused, not kept: the cover controller reports it failed with the reason manual-hold , and the requester asks again later. The controller’s behaviour is unchanged; only the guide, help and reference were wrong. 7.0 removes what 6.x deprecated. Every node that talks MQTT now does so only through its Broker , Node-RED’s own MQTT broker config node: it subscribes, publishes and runs its startup each time the broker connects by itself (the circadian lighting policy and the scene run theirs as the flows start, and only announce on a connect). The old paths around it, MQTT in and MQTT out nodes, a publication output and a Status node’s “connected”, are gone. The display and AVR controllers no longer reach their devices themselves: every device is a device node wired to them. The backlighting controller drives its backlight only as a light, through the light contract. Each removed path shows itself, as an invalid node or a warning in the log and a note on the node’s status, rather than failing silently. For each change, step by step, with what you see on the node’s status and what to do on 6.8 before upgrading: Upgrade to 7.0 . When you upgrade from 6.x Replace the renamed nodes. 22 node types have new names that say what they are: device nodes start home-device- , lighting nodes home-lighting- , theatre nodes home-theatre- (each reference page gives both names). A node saved under its old name still works through 7.x, as before, and warns once per deploy that it was renamed; on the canvas it shows “renamed · ” before its label, and the old names are hidden from the palette. Open one and choose Replace this node , or Replace all for every renamed node at once: each keeps its id, settings, position, group, Broker, credentials and wires, and one undo puts them all back. Nodes on a locked flow are left, and counted in the message. 8.0 removes the old names. In a flow you import or write by hand, use the new names. Choose a Broker on every node that talks MQTT. A device node (zigbee2mqtt light, cover, sensor, power and button, shelly cover, switch and power, wled, Everything Presence One, Apollo R PRO-1) without a Broker is an invalid configuration. A publishing node (room lighting controller, circadian lighting policy, motion lighting policy, occupancy fusion, cover controller, AVR controller, scene, house schedule MQTT, theatre state contract) with Publish set to MQTT state or MQTT state and Home Assistant discovery and no Broker keeps running its job, so a room still controls its lights, but publishes nothing and reads no set topics: it warns once per deploy and shows not publishing: choose a Broker on its status. Set to Don’t publish , a publishing node talks no MQTT and needs none; the house schedule MQTT node and the theatre state contract always publish. A node saved before 6.2 on MQTT in and out nodes no longer works that way. Opening and saving a node offers the first broker in your flows. Delete the MQTT out nodes the publishing nodes fed. The publication output is removed where it was a node’s last output: the circadian lighting policy, motion lighting policy, occupancy fusion and theatre state contract now have one output, the scene and AVR controller two, the cover controller three, and the house schedule MQTT node none. The editor drops the saved wires from the removed port. The first output is gone from six nodes. The room lighting controller, zigbee2mqtt light, zigbee2mqtt cover, shelly cover, shelly switch and display controller no longer have their first output: it sent MQTT to an MQTT out (on the display controller, the projector’s power toggles), and sends nothing in 7.0. A node saved before 7.0 keeps it, labelled “unused since 7.0”, so its other wires stay where they are; Replace drops its wire and moves the later ones down a port. The room’s light commands are then its output 1 and its readings output 2; the light’s, cover’s and shelly cover’s readings output 1; the shelly switch’s switch messages output 1 and readings output 2; the display controller’s state output 1 and its device output 2. Delete the Status nodes. A Status node’s “connected” is never a node’s startup any more: a node runs its startup as its Broker connects (the circadian lighting policy and the scene, as the flows start). A Status node’s message wired into a node isn’t acted on: the node warns once per deploy and shows Status node not used . Delete the MQTT in nodes on set topics, and send the node’s own message instead. A set topic sent by wire (or the theatre contract’s request topic) isn’t acted on: the node warns once per deploy, naming the message to send, and shows topic by wire not used . Home Assistant’s set topics reach the node through its Broker. A flow sends the node’s own message, unchanged from 6.x: msg.lighting , msg.payload for a cover, msg.scene , msg.theatre , msg.avr , {source, payload} for motion, and so on. A device topic sent by wire to a device node has not been acted on since 6.6. Switching Publish off no longer clears the node’s old topics. A node set to Don’t publish talks no MQTT, so its retained state and Home Assistant entities stay until you remove them: delete the node while it still publishes, with a “Modified nodes” or “Modified flows” deploy, or delete its device in Home Assistant. Deleting a node that publishes still clears everything it published, and a node still goes offline as it stops. Move an AVR controller still on Denon text to a denon avr node. The controller no longer writes or reads Denon’s text itself. One saved with Receiver commands set to Denon text, or saved before 6.7 without the setting, sends the receiver nothing until it is set to neutral: it warns once per deploy, and its status ends receiver: add a denon avr node, then set Receiver commands to neutral . Everything else it does, its state, Home Assistant and volume, carries on. Add a denon avr node with the receiver’s host, and put the source codes from the controller’s Sources in its own Sources . Wire the controller’s output 1 into it and its output back, delete the TCP nodes, then set Receiver commands to neutral. The editor doesn’t switch it for you. A Denon line still wired in isn’t read: the node warns once and shows Denon text not read . Move the display controller’s projector power to a broadlink ir node on its device output. The controller no longer sends power toggles or its own confirm press. One saved with Projector power on toggles, or saved before 6.7 without the setting, sends the projector nothing until it is set to set_power: it warns once per deploy, and its status ends projector: wire broadlink ir to its device output, then set Projector power to set power . The TV, the screen and everything else carry on. Wire the broadlink ir node from its device output (its last: output 3 on a node saved before 7.0, output 2 once replaced), with its Confirm press after set if your projector asks to confirm switching off, delete its wire from the first output, then set Projector power to set_power. Its Projector shutdown confirm delay is unused, with no row in the dialog. Wire the display controller’s devices as device nodes on its device output, and clear its hosts. Its own connections are gone: TV host (and the TV’s pre-shared key on it), Screen controller host and Projector power meter host (or projectorMeterHost , its name before 5.0, no longer an invalid configuration). A saved host is ignored: the node warns once per deploy, and its status names the node to add: TV host: add a sony bravia node on its device output , screen host: add a shelly cover node on its device output or meter host: add a shelly power node on its device output . Wire each from its device output and back into the controller: a sony bravia node, with the TV’s pre-shared key set on it; a cover node for the screen, such as shelly cover , with MQTT on on the Shelly; and a power meter node, a shelly power node ( Switch ID 1 for the Shelly the host read, with MQTT on) or a zigbee2mqtt power node. Then clear the hosts: the dialog shows a saved one only so it can be cleared. Transport timeout milliseconds is unused, with no row. Calibrate the projector screen. Through its cover node the screen must be calibrated, or every display request fails with reason not-calibrated , and the shelly cover node’s status says not calibrated: calibrate it in the Shelly app; that needs power metering . A Shelly calibrates only on a channel that meters power, so a screen on a channel without metering, which only the removed Screen controller host could drive, needs one that has it. Drive the backlight as a light. The backlighting controller’s own device messages, msg.backlightingCommand out and msg.backlighting readings back, are gone. One saved with Drives set to backlighting messages, or saved before 6.8 without the setting, sends the backlight nothing until it is set to a light: it warns once per deploy, and its status ends backlight: wire a light to output 1, then set Drives to a light . Its theatre side carries on, so a request fails for the backlight, as nothing confirms it. A device reading on the old messages wired into it isn’t read: it warns once and shows backlighting readings not used: wire the light back . Give the backlight’s node a Target , such as a wled node (whose Target is now required: one without is an invalid configuration), wire it from output 1 and back into the controller, then set Drives to a light with that Target . The editor doesn’t switch it for you. Remove anything else on the old messages: the wled node no longer takes msg.backlightingCommand (it warns once and shows backlighting command not used: send msg.light ) and no longer sends msg.backlighting readings. The theatre’s own msg.backlighting requests are unchanged. Send area-enabled to each motion lighting policy in place of global-enabled . The house-wide enable is gone: a global-enabled message isn’t acted on, and the policy warns once per deploy and shows global-enabled not used: send area-enabled . The policy no longer reads or writes MOTION_ENABLED_STATE in global context, so a false left there by 6.x is ignored and motion runs by each policy’s own area-enabled . As a policy starts with one there, it warns once and shows global-enabled false ignored: send area-enabled . Send area-enabled false to each policy that should stay off, delete MOTION_ENABLED_STATE in the Context sidebar, and remove the flow that sent global-enabled . Wire a light’s msg.light reading into the motion lighting policy, not its own report. msg.source = \"light\" with a device’s state, such as {state: \"OFF\"} , isn’t acted on, so it no longer cancels a vacancy timer: the policy warns once per deploy and shows light payload not used: wire msg.light . Wire the reading from the light’s node, or the room controller’s readings output. The msg.light reading works as in 6.x. Send occupancy fusion true or false , not a device’s report. An object payload, such as {occupancy: true} , {motion: true} or {presence: true} , isn’t acted on: the node warns once per deploy and shows device payload not used: send true or false . Wire a sensor node ( zigbee2mqtt sensor , Everything Presence One , Apollo R PRO-1 ), which sends the boolean, or a change node that sets the payload to it. true , false and the strings such as \"on\" and \"occupied\" work as before. Send the switch policy {action} alone. A switch-action whose payload is a device’s whole report (its action beside battery, link quality and so on) isn’t acted on: the node warns once per deploy and shows device report not used: send {action} . Wire a zigbee2mqtt button node, which sends {action} alone, or a change node that keeps only the action. {action} alone, and an action as a string, work as before. Give the room only the light values the light contract names. An intent’s values other than brightnessPct , colorTempKelvin , colour ( {hue, saturation} ) and transitionSeconds , such as an effect, a device’s own color ( {x, y} or {hue, saturation} ) or Zigbee2MQTT’s transition , are no longer passed to the light. They are left out and the rest of the intent is acted on: the room warns once per deploy and shows unnamed light fields left out . An activity lighting profile or a scene with an effect in its values gets it left out the same way. Use the named fields; an effect has no named field yet."
 },
 {
  "title": "Releases and upgrading",
  "section": "Version 6",
  "description": "6.0 takes circadian lighting out of the room controller into its own node, the circadian lighting policy , whi",
  "url": "releases.html#v6",
  "text": "6.0 takes circadian lighting out of the room controller into its own node, the circadian lighting policy , which sends rooms the style to use. The room controller applies whatever style it is sent, and a light can be marked on/off only. The room controller also stops speaking Zigbee2MQTT: it sends each light neutral commands through an adapter, the new zigbee2mqtt light node, whose messages to the light are byte for byte what the room sent before, and passes each light’s readings to activity lighting. 6.0 also gathers every change that asks something of you: it needed Node.js 24 (releases after 6.3.0 run on 22.9 again), takes only true or false on enable inputs, removes what 5.0 deprecated, and no longer lets code import the package’s files. Each of these shows itself, as an invalid node or a warning in the log, rather than failing silently. It also brings what was added since 5.0.0: the zigbee2mqtt cover and shelly switch nodes, discovery announced as the flows start, and a Shelly script that keeps a detached wall switch working without Node-RED. When you upgrade from 5.x Migrate every room lighting controller. A room saved before 6.0 is an invalid configuration, and its lights don’t respond, until you migrate it. In its edit dialog, click Create Zigbee2MQTT light nodes to add and wire a zigbee2mqtt light per light (a light whose topics weren’t Zigbee2MQTT’s is flagged, to set up by hand on the neutral light contract). Add a circadian lighting policy, copy the room’s old circadian, sleep and schedule settings into it (the room’s edit dialog lists them), move any Home Assistant switches, set topics and flows that changed circadian lighting or sleep over to it, then click Done , which keeps only each light’s id in Targets JSON. A room that should stay unstyled needs only the light nodes and that last step. A flow that filtered the room’s output by the old command topics must now take the light nodes’ output. Follow the step-by-step migration in the 6.0.0 notes . Check your Node.js version before you update the package: 22.9 or newer for releases after 6.3.0, 24 or newer for 6.0.0 to 6.3.0. Send true or false to enable inputs: the motion policy’s area-enabled , global-enabled and pause , and the circadian lighting policy’s circadian and sleep messages. Strings such as \"ON\" are refused with a warning. Home Assistant’s own ON and OFF on the …/set topics still work. Mark a person’s change with manual: true . An intent’s values alone no longer make a light manual. Replace what 5.0 deprecated (see Version 5 ): Zigbee2MQTT’s brightness and color_temp in intents and activity lighting profiles, the receiver’s 0-98 volume, and the display controller’s old projector meter setting. Code that imports the package’s files directly now fails: only the nodes are a public interface. Installing and using the nodes is unchanged. A 6.2 regression, fixed in 6.6.0 From 6.2 to 6.5, a node with a Broker silently ignored any message wired into it on one of its MQTT set topics, taking it for an MQTT in node left over from before. So a flow’s own requests to it were lost: a theatre state contract with a Broker took no activity requests from its flow, which had no other way to send one. Wired set-topic messages are acted on again, with a Broker or without, and the theatre contract has its own wired request, msg.theatre = {kind: \"request\", requestId, activity} . A node now says on its status, and in a warning once per deploy, whenever it doesn’t act on a wired message. A broker reconnect abandoned work in flight, fixed in 6.6.0 From 6.2 to 6.5 with a Broker , and from 6.1 without one (a Status node’s MQTT out “connected”), every reconnect ran a node’s startup, as its first connect does. The receiver controller failed a volume change in flight with reason restart and dropped a pending power or source change, and a cover controller replaced a move in flight with a fresh reading. Now only a node’s first connect, its start, runs its startup, with a Broker or through a Status node; on a reconnect, those two only republish their state and discovery, and the work carries on. Deprecated in 6, removed in 7.0.0 The backlighting controller’s own device messages, msg.backlighting to and from its transport: a controller saved before 6.8 still drives them, but warns once per deploy and says so on its status. Set its Drives to a light and its Target to the light’s, and wire the light’s node (a wled node with that Target, or any light node) from output 1 and back. The theatre’s own msg.backlighting requests are unchanged. Removed in 7.0: see Version 7 . A node that talks MQTT without a Broker: a publishing node (or the room) publishing through its output to an MQTT out, a device node saved before 6.2 on MQTT in and out nodes, and a Status node’s “connected” standing in for a node’s startup. Each still works, but now says so once per deploy, in a warning and a note on its status ( choose a Broker before upgrading: 7.0 requires one ). Choose the node’s Broker before upgrading to 7.0, then remove the MQTT in, MQTT out and Status nodes wired to it: in 7.0 these nodes require a Broker, and one upgraded without it can’t publish that it is offline, so Home Assistant keeps showing its last state. Removed in 7.0: see Version 7 . A device’s own report as the switch policy’s switch-action (a Zigbee2MQTT state with its action beside battery, link quality and so on): it still works, but warns once per deploy and says so on its status. Wire a zigbee2mqtt button node instead, which sends {action} alone. Removed in 7.0: see Version 7 . The AVR controller writing Denon’s text itself: a controller saved before 6.7 still sends the receiver’s text on output 1 (to a TCP node) and reads its lines, but warns once per deploy and says so on its status. Set its Receiver commands to neutral, list its Sources by name, and wire a denon avr node (with the source codes) from output 1 back into it, in place of the TCP nodes. Removed in 7.0: see Version 7 . A device’s own report as occupancy fusion’s payload (an object such as {occupancy: true} ): it still works, but warns once per deploy and says so on its status. Send true or false , as the sensor nodes do. Removed in 7.0: see Version 7 . A device’s own light report to the motion policy ( msg.source = \"light\" with a state ): it still cancels a vacancy timer on OFF , but warns once per deploy and says so on its status. Wire the light’s msg.light reading in instead, from its light node or the room controller’s third output. Removed in 7.0: see Version 7 . Light fields the light contract doesn’t name: an intent’s values other than brightnessPct , colorTempKelvin , colour ( {hue, saturation} ) and transitionSeconds , such as Zigbee2MQTT’s effect or transition , still reach the light as they are, but the room warns once per deploy. Use the named fields. Removed in 7.0: see Version 7 . The display controller’s projector power toggles on output 1: a controller saved before 6.7 still sends them, and its own confirm press, but warns once per deploy and says so on its status. Set its Projector power to set_power and wire a broadlink ir node from output 3 back into it, with its Confirm press after set if your projector asks to confirm switching off. Removed in 7.0: see Version 7 . MQTT topics sent by wire: a node’s input is the flow’s, this package’s own messages; its MQTT topics are its Broker’s. A set topic sent by wire (as from an MQTT in node) still works, but warns once per deploy and says so on the node’s status, naming the message to send instead. In 7.0, nodes that talk MQTT (device nodes, and publishing nodes when they publish) require a Broker , and read their topics only through it; nodes that don’t talk MQTT never need one. Refused from 7.0: see Version 7 . The house-wide motion enable, global-enabled : a motion lighting policy still obeys it, and the policy that receives it shares it with every other through global context, but each policy now warns once per deploy and says so on its status. Send area-enabled ( true or false ) to each motion lighting policy instead. A false it left behind stays in global context, so to move off it: send area-enabled to each policy, send global-enabled: true once (or delete MOTION_ENABLED_STATE in the Context sidebar’s global context), then remove the flow that sent it. Removed in 7.0: see Version 7 . The display controller’s own TV connection, its TV host and TV pre-shared key : it still works, but warns once per deploy and says so on its status. Clear TV host , wire a sony bravia node from the controller’s output 3 back into it, and set the TV’s pre-shared key on the sony bravia node: it isn’t carried over. Removed in 7.0: see Version 7 . The display controller’s own projector power meter, its Projector power meter host : it still works, but warns once per deploy and says so on its status. Clear it and wire a power meter node, such as shelly power , from the controller’s output 3 back into it. The host read the Shelly’s switch 1 over HTTP: set the shelly power node’s Switch ID to 1 , and turn on MQTT on the Shelly with your broker. Removed in 7.0: see Version 7 . The display controller’s own screen connection, its Screen controller host : it still works, but warns once per deploy and says so on its status. Clear it and wire a cover node for the screen, such as shelly cover (the screen calibrated for positions), from the controller’s output 3 back into it. The host used the Shelly’s HTTP API; shelly cover uses MQTT, so turn on MQTT on the Shelly and note its topic prefix. Removed in 7.0: see Version 7 . Details: the release notes for 6.0.0 , 6.4.0 and 6.5.0 notes."
 },
 {
  "title": "Releases and upgrading",
  "section": "Version 5",
  "description": "5.0 separates the decisions from the devices they drive. Requests to lights and the receiver use plain units (",
  "url": "releases.html#v5",
  "text": "5.0 separates the decisions from the devices they drive. Requests to lights and the receiver use plain units (percent, kelvin and dB) instead of Zigbee2MQTT’s brightness and mireds and the receiver’s 0-98 scale, so the decisions no longer depend on one kind of device. The display controller’s settings are named by role, and the projector’s power can come from any meter. It also adds the shelly cover adapter, and fixes theatre recovery and screen handling. When you upgrade from 4.x Lighting values: send brightnessPct (0-100) and colorTempKelvin in lighting intents and activity lighting profiles. Brightness 64 becomes 25%, and color_temp 400 becomes 2500 K (1,000,000 ÷ mireds). 0% is the dimmest level, not off. Receiver volume: send valueDb in volume requests (80 on the receiver’s 0-98 scale is 0 dB). Open and save the AVR controller to store its volume bounds in dB, and update any flow or automation that reads the published volume, which is now in dB. Display controller: open and save it to store its renamed settings. Without the built-in power meter host, wire its new third output to ask your meter for the projector’s power, unless the meter reports on its own at least once every query timeout. Screen: a saved viewing position must be above 0 and at most 100, or empty; with none, the screen opens fully with its own command. Code that imports the package’s files directly: the display transport moved to dist/lib/transports/display-transport . Only the nodes are a public interface. Deprecated in 5, removed in 6.0.0 Deprecated in version 5 Old form Use instead In 6.0.0 brightness (1-254) and color_temp (mireds) in lighting intents and activity lighting profiles brightnessPct and colorTempKelvin Left out of an intent, with a warning; an activity lighting profile using them is invalid. value on the receiver’s 0-98 scale in volume requests valueDb Rejected with removed-volume-value , with a warning. A receiver node that still holds only its 0-98 volume bounds is an invalid configuration until its dB bounds are set. The display controller’s saved setting projectorMeterHost Set Projector power meter host ( projectorPowerMeterHost ), itself deprecated in 6.5.0: use a power meter node No longer read; a node naming only the old key is invalid. Details: 5.0.0 release notes and the 5.0.0 notes in the release history . Sources: the 6.0.0 and 5.0.0 release notes; package.json; CONTRIBUTING Releases."
 },
 {
  "title": "Release history",
  "description": "The notes of every release from 3.0.1 to 8.2.1: changes, fixes and what to do when updating.",
  "url": "release-history.html",
  "text": "Every release's notes, newest first, as written when it came out: what changed, and what to do when updating from the one before."
 },
 {
  "title": "Release history",
  "section": "About these notes",
  "description": "Each release’s notes, newest first, as written when it came out. For what each major version asks of you, step",
  "url": "release-history.html#about",
  "text": "Each release’s notes, newest first, as written when it came out. For what each major version asks of you, step by step, start at Releases and upgrading ; for 7.0, Upgrade to 7.0 . Older notes describe nodes by the names and settings they had then."
 },
 {
  "title": "Release history",
  "section": "8.2.1",
  "description": "Added: a requestId on every control. Mode, Target, End boost and hot water’s Boost take JSON with an optional ",
  "url": "release-history.html#821",
  "text": "Added: a requestId on every control. Mode, Target, End boost and hot water’s Boost take JSON with an optional \"requestId\" beside their plain forms, which work as before ( {\"mode\": \"heat\", \"requestId\": \"…\"} , {\"target\": 21.5, \"requestId\": \"…\"} , {\"minutes\": 60, \"requestId\": \"…\"} , {\"requestId\": \"…\"} ), echoed on Last request, so a card waits for each control’s own answer. A Target change in auto keeps its id through the hold it becomes. Narrowed again in 8.2.1: hot water boosts are exactly 60 minutes. 8.2 took any hot water boost of 60 minutes or more. Boosts of 90 and 120 minutes were then seen running for 60, while the node said 90 and 120. A hot water boost of any length but 60 is now refused, with the reason this receiver boosts hot water for exactly 60 minutes , shown on the hot water node’s status and its Last request. Use Boost 60 min , or send 60 to home/<area>/hot-water/boost/set . The heating’s boosts are unchanged. Fixed: ending a boost that started from manual heat set by a request (Mode heat, say) went back to the schedule: the node kept its mode before the boost only from the receiver’s own reports, and the receiver says nothing more once a request is confirmed. Now a confirmed request sets it, so ending the boost goes back to heat at its setpoint. Fixed: the zigbee2mqtt heating node reads each channel’s weekly schedule itself (a /get , never a write): on start when a week is incomplete, and daily, so a week no longer stays blank for good after a context loss or on a new install. Fixed: a boost or hold whose minutes left read back other than those asked (more than 2 minutes off) is no longer confirmed: it fails with duration-differs , so a result never says a length the receiver doesn’t run."
 },
 {
  "title": "Release history",
  "section": "8.2.0",
  "description": "Schedule: the heating and hot water nodes publish each channel’s 7-day schedule, read-only, as retained JSON o",
  "url": "release-history.html#820",
  "text": "Schedule: the heating and hot water nodes publish each channel’s 7-day schedule, read-only, as retained JSON on home/<area>/heating/schedule/state and home/<area>/hot-water/schedule/state : {source, days, readAt} , Monday first, every day from 00:00 carried over from the day before, an off period off with no setpoint. In Home Assistant, a Schedule timestamp sensor with the week as its attributes, always announced, blank until read: a card can draw the week from the node, never reading the receiver. New entities: sensor.<area>_heating_schedule and sensor.<area>_hot_water_schedule . Added: Last request. The heating and hot water nodes publish each channel’s last request and its outcome as retained JSON on home/<area>/heating/request/state and home/<area>/hot-water/request/state , refused controls included, so a card waits for its own answer: send \"requestId\" with a heating boost and watch for it with confirmed , failed or refused , within 90 s. In Home Assistant, a Last request sensor: sensor.<area>_heating_last_request and sensor.<area>_hot_water_last_request . Fixed (regression in 8.1.0): a heating boost or hold to a half-degree setpoint (21.5 °C, say) was dropped by the receiver to its base within about 5 s and heated nothing, while the node showed it confirmed. 8.1.0 wrote the setpoint before the duration; 8.2 restores the 8.0 order (mode, hold, duration, then setpoint), with which the same boost holds and heats, and such a boost is now confirmed only once its setpoint holds. Narrowed in 8.2: hot water boosts are 60 minutes at least. A hot water boost under 60 minutes is now refused, with the reason this receiver boosts hot water for 60 minutes at least , shown on the hot water node’s status. The receiver was seen carrying out 60 minutes whatever was written, so a 30-minute boost was never one. The hot water Boost 30 min button is removed ( button.<area>_hot_water_boost_30 ), and the node clears it from Home Assistant itself. Use Boost 60 min , or send 60 or more to home/<area>/hot-water/boost/set . The heating’s boosts are unchanged. Fixed: a heating boost or hold is confirmed only once the receiver has held its setpoint for 10 s. A receiver of this kind was seen taking a boost’s setpoint and going back to its schedule’s 1 °C off about 5 s later, mode and minutes kept: the boost heated nothing, but was shown as confirmed and running. Now it fails ( setpoint-not-kept ), and the heating node ends its own boost or hold that the receiver didn’t keep, once, with a request of its own ( origin node ), even in dry run, since it only stops a boost that does nothing: one that fails so, or, confirmed, goes back to the schedule’s off. A temperature a person changes during it, on the wall thermostat, is theirs: shown as read, never ended. Until it’s ended, Override is unknown with no target. A boost made on the receiver is reported as read."
 },
 {
  "title": "Release history",
  "section": "8.1.0",
  "description": "Breaking in 8.1: heating boosts say their temperature. A heating boost is JSON on home/<area>/heating/boost/se",
  "url": "release-history.html#810",
  "text": "Breaking in 8.1: heating boosts say their temperature. A heating boost is JSON on home/<area>/heating/boost/set : {\"minutes\": 30, \"setpointC\": 22} , minutes 1 to 360 and the setpoint 5 to 32 °C in half degrees. A bare number such as 30 is refused, with a warning and a note on the node’s status. The heating’s Boost 30 min and Boost 60 min buttons are removed ( button.<area>_heating_boost_30 and button.<area>_heating_boost_60 ), and the node clears them from Home Assistant itself: a dashboard card or script that pressed them sends the JSON instead. Hot water’s Boost buttons stay. No entity is renamed. Heating boost with temperature and duration: boost/set takes {\"minutes\", \"setpointC\"} , both needed, so a dashboard or integration boosts to a stated temperature for a stated time. Heat target is now only what Heat heats to. Override: one published state for the heating and hot water nodes, so every client reads it rather than working it out: an Override sensor ( schedule , manual , hold , boost , off or unknown ; hot water has no hold ), with target_c and ends_at attributes, and an Override ends timestamp sensor, always announced. A hold made on the receiver itself reads as a hold. The Boost binary sensor is on only for a real boost, not for a hold the node asked for. New entities: sensor.<area>_heating_override , sensor.<area>_heating_override_ends , sensor.<area>_hot_water_override and sensor.<area>_hot_water_override_ends . Room temperature and Calling for heat: the heating node publishes the Room temperature it goes by (the independent room sensor’s while current, else the receiver’s), and both nodes a Calling for heat binary sensor from the receiver’s running, each blank while unknown or while reporting is a problem, always announced: a thermostat card can be drawn from the nodes’ own entities. New entities: sensor.<area>_heating_room_temperature , binary_sensor.<area>_heating_calling and binary_sensor.<area>_hot_water_calling . Write order: the zigbee2mqtt heating node writes a boost’s or hold’s duration last, after its setpoint, as the receiver’s own wall control writes it; on this receiver the order hasn’t been shown to matter. Corrected in 8.2: that was wrong. With the setpoint before the duration, the receiver dropped a half-degree boost setpoint and the boost heated nothing; 8.2 restores the 8.0 order. Refusals: a refused heating or hot water control warns once per deploy for each control, so one refusal never hides another."
 },
 {
  "title": "Release history",
  "section": "8.0.0",
  "description": "Breaking: 8.0 removes the compatibility 7.x kept for older flows. Older node names, the old publishing setting",
  "url": "release-history.html#800",
  "text": "Breaking: 8.0 removes the compatibility 7.x kept for older flows. Older node names, the old publishing settings, a room’s pre-6.0 settings, light values in Zigbee2MQTT’s units, Denon text and 0–98 volumes, the display’s own device hosts and projector toggles, backlighting device messages, and the policies’ old inputs are no longer read. Each is refused visibly, or makes the node an invalid configuration naming what to do. Change your flows on 7.x first: Upgrade to 8.0 has a step for each. Changed (breaking): two heating node entities in Home Assistant change, with no alias for the old ones. Setpoint (from 7.9) is now Target , a new entity ( number.<area>_heating_target ), and Scheduled setpoint (from 7.8) is removed: the Target shows the schedule’s step on auto. The node clears their old entries from Home Assistant itself; dashboard cards and automations that name them stop working until changed. See When you upgrade from 7.x . Before upgrading, follow Upgrade to 8.0 . Heating Target: the heating node’s Setpoint control becomes one thermostat-style Target : what the heating aims for now, by mode (on auto the schedule’s current step, in heat the receiver’s setpoint, in a boost or hold its setpoint, off blank), never a device’s own value. Changing it on auto asks for a neutral hold until the schedule’s next change, which the zigbee2mqtt heating node sets as a boost to then; in heat, heat at it. A new Heat target setting (20.5 °C unless changed) is what Heat and Boost heat to with no current target. The zigbee2mqtt heating node says the receiver’s 1 °C off period as a neutral target off ( targetOff ), in its readings and schedule, so the Target is blank then and the status says off by schedule . Fixed (safety): a boost or hold is never sent into a heating or hot water channel that’s off, where on this kind of receiver it was seen never to end. The zigbee2mqtt heating node refuses one, the Boost buttons are refused while off, and hygiene asks nothing then, saying hot water off . Fixed (safety): frost protection never lowers the receiver’s target: it asks nothing while the receiver already heats or aims a degree above the floor or more, where its boost to the floor + 1 used to cut a higher target. It waits 10 minutes after anyone else’s request rather than asking again at once. With the heating off it keeps the floor by asking for heat at a degree above it, then off again once there, unless a person changed the mode meanwhile. Fixed: a heating request restored after a restart whose deadline passed while Node-RED was down is dropped with a failed result, never sent late; a hold or boost sent again has its minutes worked out from its end; a hold is confirmed only once its setpoint reads back; and the Target shows a receiver’s off as blank during a boost, not the setpoint that was asked for. Fixed: the hygiene policy boosts only with a current cylinder probe reading (else no reading ), and after 2 windows in a row ending without reaching Hygiene at it stops and says to check the probe and the cylinder thermostat, rather than boosting every night. Frost protection doesn’t act on a room sensor reading more than 2 hours old, even with Stale after 0. A Target change on auto holds to the schedule’s next change or 6 hours, whichever comes first, rather than being refused. Heating history: every heating request says who asked ( origin : a control, the hygiene or frost policy, or a flow) and why ( reason ), and its results carry both, with the kind of ask; the heating and hot water nodes say each change of a policy’s state as an event, dry run’s included. The InfluxDB example stores them as heating_command and heating_policy points, and its guide gains queries for a command timeline, failed commands, hygiene runs, frost activations and dry-run decisions. Fixed (safety): frost protection restores off only while the receiver still shows its own override, so a person’s own heat or boost is never switched off; a policy’s request with no result in 10 minutes counts as failed, so a policy never stalls; no boost or hold is sent before a channel’s mode is known; frost keeps its override of off across a redeploy, and says so if restoring off fails."
 },
 {
  "title": "Release history",
  "section": "7.10.0",
  "description": "Nothing to migrate from 7.9.0. The new policies are off until their settings are filled in, and in dry run unt",
  "url": "release-history.html#7100",
  "text": "Nothing to migrate from 7.9.0. The new policies are off until their settings are filled in, and in dry run until that is turned off. Heating policies: the hot water node can heat the cylinder for hygiene, every so many days in a window you set (such as overnight), boosting until its probe reads Hygiene at and renewing a boost the receiver cuts short, at most 4 times a window; the heating node can keep the house above a frost floor, boosting to a degree above it from the room sensor’s or the receiver’s temperature, and says so when the receiver doesn’t heat. Both are off until set, start in dry run (saying what they would ask for), ask only through the heating request contract, and show in Home Assistant as Hygiene due, Hygiene policy and Frost protection. Hygiene ends its boost: once the probe reads Hygiene at during the hygiene policy’s own boost, it ends that boost, so the hot water goes back to its schedule; a boost it didn’t start is never ended. Fixed: a heating request for auto, the receiver’s own schedule, now sets the receiver to heat with its hold off, which follows the schedule, and is confirmed only by that; the receiver’s own auto mode was seen not to follow it. Ending a boost goes back to the schedule when the boost started from it."
 },
 {
  "title": "Release history",
  "section": "7.9.0",
  "description": "Nothing to migrate from 7.8.1. The heating and hot water nodes gain a second output, for their controls’ reque",
  "url": "release-history.html#790",
  "text": "Nothing to migrate from 7.8.1. The heating and hot water nodes gain a second output, for their controls’ requests; it sends nothing until a Home Assistant control is used. Heating controls through Node-RED: the zigbee2mqtt heating node takes requests on its input (a mode, a setpoint, a boost or ending one) and sets the receiver with one Zigbee2MQTT setting each, confirmed only from a fresh read-back, sent again a bounded number of times, and otherwise failed visibly; with no request it only reads. The heating and hot water nodes add Home Assistant controls, always announced: Mode, Setpoint (heating), Boost 30 and 60 min and End boost. Each press is a request on their new second output, for the zigbee2mqtt heating node, and its result shows on their status. Wire it, then disable or hide the receiver’s own Zigbee2MQTT climate entities in Home Assistant, so only one path commands the receiver. Nothing decides on its own yet."
 },
 {
  "title": "Release history",
  "section": "7.8.1",
  "description": "Nothing to migrate from 7.8.0: two fixes (#379, #378). Heating room temperature: the heating node takes an ind",
  "url": "release-history.html#781",
  "text": "Nothing to migrate from 7.8.0: two fixes (#379, #378). Heating room temperature: the heating node takes an independent room temperature from any device node’s temperature reading (°F converted), kept apart from the receiver’s, ignoring a multi-measurement device’s other readings quietly. Its warm-up rate is learned from it once wired; Room temperature frozen stays on the receiver’s temperature. Nothing new in Home Assistant. Unwired, nothing changes. Fixed: the Shelly Gen1 temperature node takes a custom MQTT id with several levels (such as house/boiler/probe , topics shellies/house/boiler/probe/… ), as a Gen1 device allows; ids with a wildcard, a space or an empty level are still refused."
 },
 {
  "title": "Release history",
  "section": "7.8.0",
  "description": "Nothing to migrate from 7.7.0. Every new setting that changes what a node reports is empty by default, so noth",
  "url": "release-history.html#780",
  "text": "Nothing to migrate from 7.7.0. Every new setting that changes what a node reports is empty by default, so nothing new is reported until it is set. Heating rates and the schedule: the heating node learns its warm-up rate (°C/h) from real runs, and shows the receiver’s scheduled setpoint and next change, as the zigbee2mqtt heating node now works them out from the receiver’s weekly schedule and sends them as a neutral schedule reading. The hot water node gives the last hygiene heat (with a new Hygiene at setting, no default), the hours since, the cylinder’s cool-down rate (water drawn left out) and its minimum and maximum today. All read-only, kept across restarts, and in Home Assistant, blank until known. Heating figures: the heating node says when its room temperature is frozen: the receiver reporting while its room temperature hasn’t moved by 0.1 °C for a new Frozen after time (no default; empty is off), with Room temperature frozen and Room temperature last changed in Home Assistant. Both nodes count their on-time today and over 7 days and their cycles today, across midnight and clock changes, with gaps unknown rather than on or off, and give Home Assistant a sensor for each. All kept across restarts; all read-only. Awair Element: a new read-only device node reads an Awair Element over its own Local API, with no cloud, and sends its temperature, humidity, CO₂, VOC, PM2.5 and score as readings, at the device’s own time; unavailable, once, when it can’t be read. The readings contract gains the sources and unit codes for them: ppm , ppb , microgram-per-cubic-metre and score . Hot water ready: with a cylinder probe, the hot water node says when the hot water will be ready: ready at or above its new Ready at setting, or an estimate while it heats ( ready in ~25 min ), learned from the cylinder’s own reheats and kept across restarts. Ready at has no default: empty says nothing of readiness, so set it to turn the estimate on; it learns meanwhile. Home Assistant gets Hot water ready at and Hot water ready sensors, blank while Ready at is empty or nothing can be said. It never sends anything to the receiver. Cover comfort temperatures: room and outdoor temperatures honour the readings contract’s unit : fahrenheit is converted, celsius or none is °C, the labels °C and °F are still taken, and any other unit is now refused visibly. Before, a reading in any unit was taken as °C. Fahrenheit: the readings contract gains a fahrenheit unit code (°F) and one shared conversion. The hot water node’s cylinder input takes a fahrenheit reading and converts it, so the cylinder stays in °C; a unit of another quantity is still refused. The Shelly Gen1 temperature node has a Unit setting, celsius by default or fahrenheit, converting the probe’s °C. Home Assistant shows °C sensors in its own unit system, so nothing else needs a unit setting."
 },
 {
  "title": "Release history",
  "section": "7.7.0",
  "description": "Nothing to migrate from 7.6.0. One visible change: a heating or hot water node’s Home Assistant reporting sens",
  "url": "release-history.html#770",
  "text": "Nothing to migrate from 7.6.0. One visible change: a heating or hot water node’s Home Assistant reporting sensor is unknown until the first report, where 7.6 showed OK. Shelly Gen1 temperature: a new read-only device node for a probe on a Shelly Gen1 temperature add-on, by index or hardware ID, sending the readings contract’s temperature in °C and its availability. Wire it into the hot water node for the cylinder’s temperature; the Heating receiver example shows how. Readings contract: a sensor’s reading is written down as one shape, the {source, payload} message the sensor readings already use plus unit as a code ( celsius , from a table of codes with their labels), observedAt (when the device took it, from which freshness is judged) and availability ( available ); see Readings contract . The hot water node’s cylinder input follows it: it takes the reading’s own time, refuses any unit but celsius , and drops the value while the probe is unavailable. Its older input still works. Stale reporting: the heating and hot water nodes’ reporting problem now also turns on once the receiver hasn’t reported for longer than their new Stale after setting (30 minutes by default; 0 never), on their own timer, and off on a fresh report. Before the first report it is unknown ( None in Home Assistant), not a healthy off. The zigbee2mqtt heating node passes on Zigbee2MQTT’s last_seen as lastSeenAt , so a cached state sent again at a Zigbee2MQTT restart refreshes nothing."
 },
 {
  "title": "Release history",
  "section": "7.6.0",
  "description": "Nothing to migrate from 7.5.1: everything in 7.6 is new. Cylinder temperature: the hot water node takes a cyli",
  "url": "release-history.html#760",
  "text": "Nothing to migrate from 7.5.1: everything in 7.6 is new. Cylinder temperature: the hot water node takes a cylinder probe’s temperature on its input ( {source: \"temperature\", payload: °C} or a plain number), passes it on as cylinderTemperatureC with its time, shows it on its status with when it was read, and gives Home Assistant a Cylinder temperature sensor. It is never the receiver’s water temperature. Unwired, nothing changes. Hold, boost and the displayed mode: the zigbee2mqtt heating node also reads a channel’s setpoint hold and its duration, when the receiver exposes them, and its readings add displayMode (auto, heat or off, as the receiver’s own app shows it), boost and boostMinutesLeft ; the raw mode is unchanged. The heating and hot water nodes pass them on, show them on their status, and give Home Assistant read-only Mode, Boost and Boost minutes left sensors. Keep a history in InfluxDB: a new guide and example that write the heating readings, every report and availability to InfluxDB 2 with Node-RED’s own nodes, with Flux queries for Grafana: hours on per day, temperature against setpoint, and the gaps between reports."
 },
 {
  "title": "Release history",
  "section": "7.5.1",
  "description": "Nothing to migrate from 7.5.0: a fix (#354, #355, #356). Theatre settles at the wanted state : the AVR control",
  "url": "release-history.html#751",
  "text": "Nothing to migrate from 7.5.0: a fix (#354, #355, #356). Theatre settles at the wanted state : the AVR controller’s manual override ends when the receiver is back as the request wanted, and it reports ready, as the backlight already did; a change away still holds it. A source an activity marks optional, such as a media player left awake under off, no longer blocks recovering that activity or makes it a manual override: it shows as degraded and is never commanded. The theatre activity controller sends manual_override once, when a target changes to it, rather than on every report, so a flow that recovers on it no longer runs again every few seconds."
 },
 {
  "title": "Release history",
  "section": "7.5.0",
  "description": "Nothing to migrate from 7.4.0: everything in 7.5 is new, or a fix. Heating and hot water: two new read-only no",
  "url": "release-history.html#750",
  "text": "Nothing to migrate from 7.4.0: everything in 7.5 is new, or a fix. Heating and hot water: two new read-only nodes, one per channel of the zigbee2mqtt heating node: they pass on its readings, show them on their status, and give Home Assistant when the receiver last reported and a problem sensor that’s on while it’s offline. The zigbee2mqtt heating node now also says when a report changed nothing ( kind: \"reported\" ), so the last report is known. Fixed: a device node added while its Broker is already connected, onto a Zigbee2MQTT topic another of the package’s nodes already follows, missed that topic’s retained message, as Node-RED’s MQTT client doesn’t subscribe again to a topic it holds. So a zigbee2mqtt heating node added next to a network health node never read its receiver, and device nodes didn’t know they were online until availability next changed. The retained message is now passed on to the node added. A topic followed only by an MQTT in node is still missed, as that node misses it too."
 },
 {
  "title": "Release history",
  "section": "7.4.0",
  "description": "Nothing to migrate from 7.3.0: everything in 7.4 is new, or a fix. zigbee2mqtt heating: a new, read-only devic",
  "url": "release-history.html#740",
  "text": "Nothing to migrate from 7.3.0: everything in 7.4 is new, or a fix. zigbee2mqtt heating: a new, read-only device node for a Zigbee2MQTT heating receiver: its heating and hot water channels as neutral readings on two outputs, its availability, and on its status how often it reports. It never changes the receiver’s settings. Alert hub quiet hours take only real clock times (00:00 to 23:59): a bed or wake time such as 24:00 makes no quiet hours, where it was read as one. The house schedule never gives such a time. Alert messages from open too long, appliance finished and leak are capped at 250 characters, as device health’s always were."
 },
 {
  "title": "Release history",
  "section": "7.3.0",
  "description": "Nothing to migrate from 7.2.0: everything in 7.3 is new, or a fix. The new nodes are in a new home alerts pale",
  "url": "release-history.html#730",
  "text": "Nothing to migrate from 7.2.0: everything in 7.3 is new, or a fix. The new nodes are in a new home alerts palette group. Door and window contacts: the zigbee2mqtt sensor node’s new third output gives a contact sensor’s reading as open, closed or unavailable (Zigbee2MQTT’s own true means closed), for the open too long and cover comfort policies, with no function node. ntfy: a new node that pushes the alert hub’s notifications to phones through ntfy (ntfy.sh or your own server), with priority by severity, one retry, and a failed send said, never silent. Leak: a new alert policy: urgent the moment a leak sensor reads wet, latched until it reads dry and a person clears it. The zigbee2mqtt sensor node’s third output now gives a leak sensor’s reading too (wet, dry or unavailable). Appliance finished: a new alert policy that follows an appliance’s run from its plug’s power, riding over mid-cycle dips, and raises an alert when it has finished (“Dishwasher finished”). Or, for an appliance that reports its own state, from a flow’s running and finished. Open too long: a new alert policy for a door or window left open: raised after its minutes (a fridge door after 10), or at once at bedtime with a house schedule, and cleared when it closes. Nothing refused silently: a Home Assistant set a node can’t use (not ON or OFF , not a time, not a position), a message a scene or the theatre activity controller can’t use, is now said, in a warning once per deploy and a note on the node’s status, where it was only traced or dropped. Nothing else changes. Alert hub: one place for every alert: deduplicated, held through flapping, repeated per severity until acknowledged, and quiet from the house schedule’s bed time to its wake time, with one summary at wake. Its notifications carry ready-made text for any notifier. In Home Assistant, through its Broker: Active alerts and Last alert sensors and an Acknowledge all button. Device health policy: a new node, in a new home alerts palette group, that raises and clears alerts ( msg.alert ) for Zigbee devices offline or low on battery, from the network health node’s readings. What’s already wrong is raised once at first start, and remembered across restarts. zigbee2mqtt network health: a new node that reads every device on a Zigbee2MQTT network, whether it’s online and its battery, and says so as neutral health readings, by listening only: it publishes nothing. The first part of alerts. Time window: start only, and On start: a start-only mode sends one message at each On time and nothing else, for things that are started rather than held (a coffee machine, a watering run); a window’s new On start can send nothing as the flows start, so a restart inside the window doesn’t start anything again. Saved windows are unchanged. Time window at sunrise or sunset: its On and Off can each be sunrise or sunset with an offset in minutes (on at sunset + 20, off at sunrise - 10), from a home location; saved windows keep their clock times. The Christmas lights example now turns on after sunset."
 },
 {
  "title": "Release history",
  "section": "7.2.0",
  "description": "Nothing to migrate from 7.1.0: everything in 7.2 is new, or a fix. Time window ( home-house-time-window ): sen",
  "url": "release-history.html#720",
  "text": "Nothing to migrate from 7.1.0: everything in 7.2 is new, or a fix. Time window ( home-house-time-window ): sends as a daily window of local clock times opens and closes (16:00 to 01:00, say), on chosen days and, optionally, between two dates each year (1 Dec to 6 Jan, across the year end). It sends true or false , or a scene’s start and end, and its state as the flows start; a closed window never ends a scene it didn’t start, and ends one it did if its off time passed while Node-RED was down (with a context store). Clock changes never move its times. A new Christmas lights example: a time window, a scene, a room, a WLED tree and a Zigbee socket. WLED On preset: the wled node applies a WLED preset, its colours and effect, each time the light turns on ( {\"on\": true, \"ps\": <id>} on <device topic>/api ); its status says the preset. Empty, it turns on as before. A WLED light that isn’t a TV backlight can be a room’s on/off light. Fixed: after a restart, a cover comfort policy’s retained reason (Home Assistant’s “Cover comfort reason”) could stay at starting : each Broker connect, and Home Assistant coming back, announced starting after the policy had evaluated. It now announces its latest reason (#319)."
 },
 {
  "title": "Release history",
  "section": "7.1.0",
  "description": "Nothing to migrate from 7.0.0: everything in 7.1 is new, for adaptive covers. The guide: Keep the house comfor",
  "url": "release-history.html#710",
  "text": "Nothing to migrate from 7.0.0: everything in 7.1 is new, for adaptive covers. The guide: Keep the house comfortable . Cover comfort policy ( home-cover-comfort-policy ), one per cover: it shades when the room is hot and the sun is on the glass, opens to the sun when it’s cold, closes at night, and opens for light otherwise. While the window reads open it asks for nothing below a safe position; while its sensor is unavailable or hasn’t reported since a start, nothing below where the cover is, and it raises nothing. A move by a button, Home Assistant or hand wins until the next morning, evening or bedtime, or while the window stays open. Margins, a minimum time between moves and a daily cap spare battery motors. After a start it reads the cover and the window before it moves anything. A new policy starts in a dry run that says what it would do; with a Broker, Home Assistant gets a switch for it and a sensor with its reason. Home location ( home-location ), a configuration node: where the home is, and the sun’s elevation, azimuth, sunrise and sunset there, worked out from the published solar equations in UTC. A new Cover comfort example , and every example flow imports without warning triangles: ten of them, the new one included, lacked settings their nodes had gained. Docs: the README is now the project’s front page, and these notes moved here. The covers guide said an automatic request ( respectManual ) waits while a person’s move holds a cover; it is refused (reported failed , reason manual-hold ) and the requester asks again. The controller is unchanged."
 },
 {
  "title": "Release history",
  "section": "7.0.0",
  "description": "7.0 removes what 6.x deprecated. Step by step, with what each node shows on its status and what to do on 6.8 f",
  "url": "release-history.html#700",
  "text": "7.0 removes what 6.x deprecated. Step by step, with what each node shows on its status and what to do on 6.8 first: Upgrade to 7.0 . The changes, with the release notes on the Releases page : MQTT only through a Broker. Every node that talks MQTT subscribes and publishes through Node-RED's own MQTT broker config node. MQTT in and out nodes around them, publication outputs, and a Status node's \"connected\" are gone; a set topic sent by wire isn't acted on. A device node without a Broker is an invalid configuration; a publishing node without one keeps working and publishes nothing. 22 node types renamed ( home-device-… , home-lighting-… , home-theatre-… ). A node saved under its old name works through 7.x and says so; open it and choose Replace this node or Replace all , which keeps its settings, wires and Broker. 8.0 removes the old names. First output dropped from the room lighting controller, zigbee2mqtt light and cover, shelly cover and switch, and display controller, as Replace moves their wires. Devices through device nodes. The display and AVR controllers no longer reach their devices; the backlighting controller drives its backlight only as a light. Removed inputs refused visibly: global-enabled , a device's own report as a policy's input, and light fields the light contract doesn't name. Each is said once per deploy in a warning and a note on the node's status. The topic root comes from each node's config, so two runtimes in one process keep their own."
 },
 {
  "title": "Release history",
  "section": "6.8.1",
  "description": "Nothing to migrate from 6.8.0. Every node now has an example flow, so the Flow Library's \"Nodes have examples\"",
  "url": "release-history.html#681",
  "text": "Nothing to migrate from 6.8.0. Every node now has an example flow, so the Flow Library's \"Nodes have examples\" check passes: Presence and motion: the zigbee2mqtt sensor, Everything Presence One and Apollo R PRO-1 nodes into occupancy fusion and the motion policy. Wall buttons: a zigbee2mqtt button per supported model, into the switch policy and a room. Home theatre equipment drives a wled light as the TV backlight, and Scene adds a zigbee2mqtt power plug. Room lighting's motion inject sends true or false , not the deprecated object payload."
 },
 {
  "title": "Release history",
  "section": "6.8.0",
  "description": "Nothing to migrate from 6.7.0. This is the last minor release before 7.0: it adds a button node and a light-ba",
  "url": "release-history.html#680",
  "text": "Nothing to migrate from 6.7.0. This is the last minor release before 7.0: it adds a button node and a light-based backlight, and warns about everything 7.0 removes that ran silently until now. zigbee2mqtt button ( home-device-z2m-button ) connects one button of a Zigbee2MQTT button or remote to the switch policy, as single, double and long presses. A Model setting picks a fixed action list taken from Zigbee2MQTT's device pages: SONOFF SNZB-01 and SNZB-01P, IKEA RODRET (E2201) and BILRESA (E2490), and the Philips Hue tap dial switch. A raw Zigbee2MQTT report wired into the switch policy is deprecated. The switch policy doesn't use long presses, and now says so once on its status. Any light can be the TV backlight. The backlighting controller's new Drives setting (a light, for new nodes) drives a light through the light contract, and the wled node with a Target is a light. Light readings now name the command they answer, and a failed command says why, from the zigbee2mqtt light, the shelly relay light and wled. A saved backlighting controller keeps its backlighting messages, deprecated. A backlight shouldn't also be one of a room's lights; a room that sees one warns. Choose a Broker before upgrading to 7.0. 7.0 requires one on every node that talks MQTT. Three ways of running without one now warn once per deploy, with the status note \"choose a Broker before upgrading: 7.0 requires one\": a node publishing through its output with no Broker, a device node saved before 6.2 on MQTT in and out, and the Status node startup without a Broker. A node upgraded without a Broker can't publish that it's offline, so Home Assistant would keep showing its last state."
 },
 {
  "title": "Release history",
  "section": "6.7.0",
  "description": "Nothing to migrate from 6.6.0. Every node saved before 6.7 keeps working as it did; what changes is deprecated",
  "url": "release-history.html#670",
  "text": "Nothing to migrate from 6.6.0. Every node saved before 6.7 keeps working as it did; what changes is deprecated, warns once per deploy and says so on the node's status, and is removed in 7.0. Devices only through device nodes. Controllers speak a neutral language, and a device node translates for one real device: denon avr ( home-device-denon-avr ) owns a Denon or Marantz receiver: its own telnet connection (no TCP nodes), the source codes, the volume in dB and its replies. Set the AVR controller's Receiver commands to neutral and wire its output 1 into the denon avr node and back. The receiver takes one telnet client at a time, so turn off Home Assistant's Denon \"Use telnet\" option. Denon text from the AVR controller is deprecated. The projector: set the display controller's Projector power to set power, and it sends the projector \"on\" or \"standby\" on output 3, only when its power reading differs. The broadlink ir node presses the buttons, including the confirm press for standby (its new Confirm press after ). The toggle on output 1 is deprecated. The light contract names a colour ( {hue, saturation} ) and a fade ( transitionSeconds ). Any other light field still passes through, with a warning; a new colour with a colour temperature is refused, visibly. The motion policy reads a light's neutral reading (the room's output 3) to cancel its vacancy timer, once all its own lights read off. The Zigbee2MQTT state report on source light is deprecated. Occupancy fusion takes true or false ; a device's own report as its payload is deprecated. The display controller's TV and screen readings name their source device , not bravia or cover (seen only in its observed record and traces). The topic root. homeAutomation: {topicRoot: \"…\"} in settings.js sets the first level of every state and set topic for the whole Node-RED; the default is still home . Theatre fixes: The AVR controller reports ready for a request the receiver already satisfies, such as switching between two activities on the same input (#265). A theatre target that never reports is refreshed, then fails the activity visibly, naming it, instead of leaving it confirming for good (#266). Activity lighting's refresh reaches each light through the room, and a Zigbee2MQTT group answers it from its last report since start, so a theatre stays available during an activity (#262, #272). wled gets an optional Host : with it, a read before WLED's first report asks WLED over HTTP, so the backlight confirms after a restart (#268). Also fixed: a cover group no longer sends a Status node's message to its covers as a request; it says so on its status (#245)."
 },
 {
  "title": "Release history",
  "section": "6.6.0",
  "description": "Nothing to migrate from 6.5.0. A Broadlink IR node, two fixes for nodes with a Broker, and corrected docs. bro",
  "url": "release-history.html#660",
  "text": "Nothing to migrate from 6.5.0. A Broadlink IR node, two fixes for nodes with a Broker, and corrected docs. broadlink ir ( home-device-broadlink-ir ) sends a projector's IR power code from a Broadlink RM4 mini, over the blaster's own local protocol: no Home Assistant, no cloud. Wire the display controller's output 1 into it. To capture a code, send it msg.broadlink = {learn: true} and press the remote's button; the code comes out to paste into Power code . Only the RM4 mini is supported for now. Wired requests with a Broker work again (#244). From 6.2 to 6.5, a node with a Broker silently ignored any message wired into it on one of its MQTT set topics, so a flow's own requests were lost: a theatre state contract with a Broker took no activity requests from its flow. They're acted on again. A set topic sent by wire is now deprecated: it warns once per deploy and says so on the node's status, naming the message to send instead, such as the theatre contract's new msg.theatre = {kind: \"request\", requestId, activity} . What a node with a Broker doesn't act on (a device topic by wire, a Status node's message, a retained set message) is now said on its status and warned once, never dropped silently. A broker reconnect keeps work in flight (#248). With a Broker from 6.2, and through a Status node from 6.1, every MQTT reconnect ran a node's startup: the receiver controller failed a volume change in flight with restart and dropped a pending power or source change, and a cover controller abandoned a move. Only the first connect per deploy runs the startup now. Also fixed: While circadian lighting is off, the circadian lighting policy sends its daytime style, so lights stop sitting at the evening wind-down (#242). A theatre activity recovered after a restart no longer counts as a 0 ms transition in the latency objective (#247). The docs: the Node.js minimum (22.9), theatre recovery and its startup message, the Home theatre activity example (now works as imported), the display controller's output 3, Shelly cover open and close, and ending a scene from a wall switch or a vacancy (#230)."
 },
 {
  "title": "Release history",
  "section": "6.5.0",
  "description": "Nothing to migrate from 6.4.0. The display controller's own device connections move into device nodes, and thr",
  "url": "release-history.html#650",
  "text": "Nothing to migrate from 6.4.0. The display controller's own device connections move into device nodes, and three of its settings are deprecated. Device nodes for the display. The display mode controller no longer needs to talk to its devices itself. Leave a device's host empty, wire the controller's output 3 into its device node, and that node's output back into the controller: sony bravia ( home-device-sony-bravia ) reads and sets a Bravia TV's power over the TV's own local REST API, with its pre-shared key kept as a credential. The screen goes through the cover contract: a shelly cover node (or any cover node) drives it. The shelly cover node now also acts on open and close, so an open-close cover controller drives a calibrated Shelly cover too, and a cover it knows is uncalibrated refuses them without moving. shelly power ( home-device-shelly-power ) reads a Shelly switch channel's metered watts over MQTT as the projector's power, like zigbee2mqtt power. Deprecated: the display controller's TV host, screen host and projector meter host. Each still works, but warns once per deploy and says so on its status; they're removed in 7.0, along with the TV's pre-shared key on the controller. To move off each: TV host: clear it, wire a sony bravia node, and set the TV's pre-shared key on that node; it isn't carried over. Screen controller host: it used the Shelly's HTTP API, and shelly cover uses MQTT: turn on MQTT on the Shelly, note its topic prefix, and wire a shelly cover node. Projector power meter host: it read the Shelly's switch 1 over HTTP: wire a shelly power node with Switch ID 1 , and turn on MQTT on the Shelly with your broker. Also fixed: A display controller's request no longer fails no-reading when its zigbee2mqtt power meter's draw is steady: after a read, the next report is passed on even when unchanged (#236). Each reference page shows its node's palette category, taken from the node (#231), and an orphaned page for a node that doesn't exist is gone (#233)."
 },
 {
  "title": "Release history",
  "section": "6.4.0",
  "description": "Nothing to migrate from 6.3.0. Node.js 22.9 or newer again. The package's minimum is back to Node-RED 5's own,",
  "url": "release-history.html#640",
  "text": "Nothing to migrate from 6.3.0. Node.js 22.9 or newer again. The package's minimum is back to Node-RED 5's own, 22.9; releases 6.0.0 to 6.3.0 asked for 24. Node.js 24 still works. This also clears the Flow Library scorecard's Node.js warning. The nodes are grouped by kind. The editor's palette has five categories (home devices, home lighting, home covers, home theatre, home house) instead of one, and every node has a short palette label, such as \"zigbee2mqtt light\" or \"receiver\". Node types are unchanged, so saved flows are untouched. The README and the documentation site list the nodes the same way. Deprecated: the house-wide motion enable. global-enabled , sent to any motion lighting policy, still switches motion lighting for every policy, but each policy now warns once per deploy. Send area-enabled to each motion lighting policy instead; global-enabled is removed in 7.0. A false it left behind stays in global context, so to move off it: send area-enabled to each policy, send global-enabled: true once (or delete MOTION_ENABLED_STATE in the Context sidebar's global context), then remove the flow that sent it."
 },
 {
  "title": "Release history",
  "section": "6.3.0",
  "description": "Nothing to migrate from 6.2.0. New device nodes replace hand-wired MQTT in, change and function nodes for sens",
  "url": "release-history.html#630",
  "text": "Nothing to migrate from 6.2.0. New device nodes replace hand-wired MQTT in, change and function nodes for sensors, power meters and a WLED backlight, and the theatre now recovers its activity after a restart. Sensors. Each feeds occupancy fusion (motion and presence, output 1) and the motion lighting policy (light level in lux, output 2), sends only changes, and shows offline on its status: zigbee2mqtt sensor ( home-device-z2m-sensor ), one per Zigbee2MQTT motion or presence sensor, with an \"Occupancy is\" setting for presence-only devices. A retained occupancy is never acted on. Everything Presence One and Apollo R PRO-1 (ESPHome), one node per device. Each finds its sensors from the device's own MQTT discovery, so a firmware rename can't break it, and falls back to known entity names without it. Turn on mqtt: discovery: true in the device's ESPHome configuration to use discovery. Occupancy fusion takes a start-up baseline from the ESPHome nodes: a room empty at start waits out its vacancy time, and an occupied one switches nothing on. Power. A zigbee2mqtt power node ( home-device-z2m-power ) reports a plug's watts. The display controller takes it as the projector's power, and a scene's new End below setting ends the scene once the device has been used and then stays below the threshold for the set time. WLED. A wled node ( home-device-wled ) drives a WLED strip for the backlighting controller: on and off, and its brightness as the reading. WLED can't be asked for its state over MQTT, so after a restart its reading comes at its next change. The theatre after a restart. With nothing saved, the display, receiver, source and backlighting controllers now answer the activity controller's probe with what their devices show, and the theatre adopts the one activity that matches, commanding nothing. It needs the display and receiver to have answered; a device that can't be asked, such as a WLED backlight, shows as unobserved until it reports. Also changed: A theatre light that never reports ends unobserved after the confirmation timeout, leaving the theatre ready but degraded instead of confirming forever, and a Zigbee2MQTT group with no state says to set retain: true for it (#186). Each device node's reference links to its maker's or project's documentation."
 },
 {
  "title": "Release history",
  "section": "6.2.0",
  "description": "Nothing to migrate from 6.1.0: flows wired the 6.1.0 way keep working. Two things are worth doing when you're ",
  "url": "release-history.html#620",
  "text": "Nothing to migrate from 6.1.0: flows wired the 6.1.0 way keep working. Two things are worth doing when you're ready. Choose a Broker, and delete the MQTT plumbing around your nodes. Every node that publishes, and every device adapter, has a new Broker setting: Node-RED's own MQTT broker node. With one, the node talks MQTT itself: publishing nodes publish their state and Home Assistant discovery, and read their set topics, themselves; device adapters (zigbee2mqtt light and cover, Shelly cover and switch) subscribe to their device's topics and send its commands themselves, and read the device each time the broker connects; each time the broker connects, and each time Home Assistant restarts, a node announces everything again, so entities come back by themselves. Its first connect is its start, and runs its startup; a reconnect never abandons work in flight: the receiver and cover controllers only republish their state and discovery then, and keep a volume change or a move going (corrected in 6.6.0; before, a reconnect failed a volume change with \"restart\"). The MQTT out, the MQTT in for set or device topics, and the Status node around that node can then be deleted. A node keeps working through its old wiring until you choose a broker: an output it no longer needs goes quiet, and a message it now gets from the broker itself is ignored, with a trace. (Corrected in 6.6.0: that also dropped a flow's own wired messages on a set topic, silently, so a theatre contract with a Broker took no requests from its flow. Set topics by wire are acted on again, and deprecated; a node's refusals are said on its status. See the releases page.) Opening and saving a node offers the first broker in your flows. The examples show the new wiring. One Publish setting. \"Publish state over MQTT\" and \"Home Assistant discovery\" become one choice, Publish : Don't publish, MQTT state, or MQTT state and Home Assistant discovery. Saved nodes read their old settings exactly as before. Also new in 6.2.0: A scene node ( home-lighting-scene ): one per scene, such as Bath or Exercise mode. While on, it holds some rooms' lights on or off and pauses motion lighting. When it ends, by request, by its safety timer (4 hours by default) or by a message your flow sends, each room gives its lights back what they were. Scenes stack, a person's change during a scene stands, and Home Assistant gets a switch for each. Lights are named by their room's Area and id. A Shelly relay as a room light. Give a Shelly switch node a Target and it becomes that light's adapter, in detached or relay mode. Fixed: Motion lighting acts on a vacancy that came while it was paused or switched off, so lights in an empty room go off when a scene or activity ends (#193). A cover acts only on its own set topics; wired to a wildcard, its own or another cover's published state no longer moves it (#198). The theatre state contract publishes a retained topic only when it changes, instead of every topic on each target refresh (#206). A theatre target's confirmation time is measured once per transition (#208), and an untimed transition no longer counts as 0 ms in the latency objective (#210). The release checksum file names the tarball alone, so sha256sum -c works next to a download (#178)."
 },
 {
  "title": "Release history",
  "section": "6.1.0",
  "description": "Nothing to migrate from 6.0.0, but check one wiring change: publishing nodes now announce themselves when MQTT",
  "url": "release-history.html#610",
  "text": "Nothing to migrate from 6.0.0, but check one wiring change: publishing nodes now announce themselves when MQTT out connects. Wire a Status node watching MQTT out into each publishing node. Node-RED's MQTT broker node connects after the flows start and drops anything sent before then, so in 6.0.0 the Home Assistant discovery and availability a node announced as the flows started could be lost after a restart or a full deploy (#185). A message from a Status node whose scope is your MQTT out node now counts as the node's startup message when it reports \"connected\", including after every reconnect. An existing startup inject keeps working. From 6.2, choose a Broker on the node instead: it announces itself on every connect, and the Status node is no longer needed. Room owners hold lights on or off, stack, and give lights back. An owner, such as an activity or the scene node (6.2.0), now keeps a light it switches off held off, so motion leaves it alone. Owners stack per light: the newest holds a shared light and hands it to the one beneath when it releases. When the last owner lets go, a light the room was running is the room's again, a light that was off goes off, and a light a person set gets its values back and stays manual. In a home theatre, a light a person changed during an activity and a later request took back now gets the person's values back when the activity ends. Also fixed: Zigbee2MQTT light nodes no longer log an error for every command meant for another light in the same room (#184). Zigbee2MQTT groups: the docs recommend retain: true under the group in Zigbee2MQTT's configuration.yaml , so the room has a group's state after a restart (#186)."
 },
 {
  "title": "Release history",
  "section": "6.0.0",
  "description": "Circadian lighting becomes its own node, the room controller reaches its lights through light adapters, 6.0 re",
  "url": "release-history.html#600",
  "text": "Circadian lighting becomes its own node, the room controller reaches its lights through light adapters, 6.0 requires Node.js 24, and it removes what 5.0 kept working for a release. Check these after upgrading from 5.x; each shows itself rather than failing silently. Every room lighting controller needs migrating. Two things moved out of the room controller: circadian lighting, sleep, the wake and bed times and the house schedule, to a new circadian lighting policy ; and each light's Zigbee2MQTT topics, to a zigbee2mqtt light node per light, which now speaks to the light. A room saved before 6.0 is an invalid configuration until you migrate it, and its lights don't respond to anything until then. Every room saved by 5.x has both, so migrate each one; its edit dialog lists everything below. One edit covers both moves: Its lights. In the room's dialog, click Create Zigbee2MQTT light nodes : it adds a zigbee2mqtt light per light, with the base topic and friendly name read from the light's old topics, wired from the room's light commands (its new second output) and back into the room, its MQTT messages to the MQTT out the room publishes through, and an MQTT in node on the light's topics when that MQTT out shows the broker. Or add them yourself: Target is the light's id, and an MQTT in node on <base>/<friendly name>/# feeds each. Delete the old MQTT in nodes on the lights' state and command topics. A light whose topics weren't Zigbee2MQTT's ( <base>/<name> and <base>/<name>/set ) is flagged: set it up by hand on the neutral light contract . A Zigbee2MQTT group works the same way: tick Zigbee2MQTT group on its node, and set retain: true under the group in Zigbee2MQTT's configuration.yaml , so the room has its state after a restart (a group can't be asked for it). Add a circadian lighting policy from the palette and wire its first output into the room controller. One policy can feed several rooms that share its settings, but its Home Assistant switches and set topics are named after its own area only: rooms in other areas lose their home/<area>/circadian/set topics and switches, so give each area that needs its own switches its own policy. Copy the room's old settings into it: wake and bed times (or its house schedule), the daytime and sleep brightness and kelvin, the refresh transition and interval (now Restyle transition and Restyle interval ), and initial sleep. The room's edit dialog lists its old values. To keep the Home Assistant switches, give the policy the room's area, set Publish to MQTT state and Home Assistant discovery (before 6.2: switch on Publish state and Home Assistant discovery ), and choose its Broker , or wire its second output to MQTT out. Move any MQTT in node on home/<area>/circadian/set , …/sleep/set , …/wake-time/set or …/bed-time/set from the room to the policy, and any flow sending {kind: \"circadian\" | \"sleep\" | \"schedule\"} . Click Done : saving keeps only each light's id in Targets JSON and clears the old circadian settings, and the room runs again. Deploy it with its policy and light nodes. A room that should stay unstyled skips steps 2 to 4. The room's own output is now three: 1, its MQTT publications (control states, availability, discovery), still wired to MQTT out; 2, light commands ( msg.light ) for its lights' nodes; 3, each light's reading, for activity lighting, which now confirms its lights from them. A flow that filtered the room's output by the old command topics must now take the zigbee2mqtt light nodes' output instead. The /set messages are byte for byte what the room sent before, proven by a regression test over 400 generated histories. As it starts, the policy clears the circadian, sleep, wake and bed entities that rooms in its area published before 6.0, migrated or not, then announces its own in the same batch, so Home Assistant can give them the old entity IDs. The room clears its own as it starts too. A 5.x room deleted rather than migrated is invalid, so it clears nothing: remove its retained topics and entities yourself. A room inside a subflow isn't found this way yet ( #171 ): migrate it and send it a startup message before you add its policy, so it clears its own old entities first. A room without a circadian policy just switches its lights on and off. Two further room changes come with it: A light's availability from its node (Zigbee2MQTT's availability) is shown on its control state ( available ) and in the room's status, and changes nothing. A light can be marked on/off only with \"onOffOnly\": true in the room's targets: it is never sent brightness, colour or a transition, and values for it are left out with a warning. Activity lighting judges each light by what it reports: one that has never reported brightness or colour temperature since start is confirmed by being on, with a warning once per deploy if a profile gives it values. An intent's values alone no longer make a light manual : only manual: true does (a wall switch's double press sends it). Before 6.0, an owner-less intent with values made the light manual, so circadian lighting left it alone; now the next style restyles it. A person changing a light an activity holds is a manual override. Before 6.0, activity lighting counted such a light as preserved and stayed ready. Now it reports manual_override for it, as the display, receiver and backlight do; lighting is optional, so the theatre is degraded, not failed, and the next activity request takes the light back. A light that was a person's before the activity is still left alone, as before. An intent's refresh: true no longer changes its transition. Before 6.0 it styled the light over the refresh transition instead of the turn-on one; the circadian policy now sends a new style whenever anything changes. The other changes: Node.js 24 or newer is required. Node.js 22 is no longer supported. Enable inputs take only true or false . The motion policy's area-enabled , global-enabled and pause , and the circadian lighting policy's {kind: \"circadian\" | \"sleep\", enabled} , no longer read strings such as \"ON\" or \"on\" . Any other value is refused: nothing changes, the node logs a warning once per input per deploy, and its status says what was refused. Before 6.0 the motion policy read \"on\" in any case as on and anything else as off, and the room controller read anything but true as off. Home Assistant's own ON and OFF on the …/set topics are unchanged: the nodes translate them. Lighting values in Zigbee2MQTT's units are gone. Intents take only brightnessPct (0-100) and colorTempKelvin : a brightness or color_temp in an intent is left out, never sent to the light, and the room controller logs a warning once per deploy. An activity lighting profile using them is an invalid configuration, shown on the node. For example, brightness 64 becomes brightnessPct 25, and color_temp 400 becomes colorTempKelvin 2500. Receiver volume is only in dB. A volume request with value (the receiver's 0-98) and no valueDb is answered volume_rejected with reason removed-volume-value , and the node logs a warning once per deploy. A node saved before 5.0 and never re-saved, with only its 0-98 minVolume and maxVolume , is an invalid configuration naming the dB setting to set, rather than getting the default bounds, which could be louder than its old cap. In the editor such a node shows as invalid until its dB bounds are set, and deploying it from the editor keeps it invalid rather than dropping the old bounds. projectorMeterHost is no longer read. Set Projector power meter host ( projectorPowerMeterHost ), itself deprecated in 6.5.0: use a power meter node. A node that still names only the old key is an invalid configuration saying so, in the editor and on deploy, until the new host is set. The package's files can no longer be imported directly. Its exports map exposes only package.json , so require or import of @avantics/node-red-home-automation/dist/… fails with ERR_PACKAGE_PATH_NOT_EXPORTED . Only the nodes are a public interface, as 5.0.0 said. Node-RED loads them by file path, so installing and using the nodes is unchanged. Also new in 6.0.0, with nothing to change: Zigbee2MQTT cover and Shelly switch nodes. The Zigbee2MQTT cover adapter replaces the hand-written function nodes in the Cover control example. The Shelly switch node follows the relay's own mode: a detached wall switch's presses go to the switch policy, and the relay is never switched. A Shelly script ( shelly/wall-switch-fallback.js ) that keeps a detached wall switch working as an ordinary switch while MQTT or Node-RED is down (see the wall switches guide). Discovery as the flows start. Every publishing node, now including the room controller and the theatre state contract, announces its Home Assistant entities once the flows start, as well as at its startup message. On a first start, a full deploy or a restart that announcement is lost, as Node-RED's MQTT broker node connects only afterwards, so from 6.1.0 wire a Status node watching your MQTT out node into each publishing node: it announces again each time MQTT out connects (see \"Send each publishing node its startup message\" below). A documentation site with a guide for each area, a reference page for every node and a releases page: avantics-hq.github.io/node-red-home-automation ."
 },
 {
  "title": "Release history",
  "section": "5.0.0",
  "description": "Separates the decision logic from the devices it drives, adds a Shelly cover adapter, and fixes theatre recove",
  "url": "release-history.html#500",
  "text": "Separates the decision logic from the devices it drives, adds a Shelly cover adapter, and fixes theatre recovery and screen handling. Check these after upgrading from 4.0: Lighting values are in percent and kelvin. Intents and activity lighting profiles take brightnessPct (0-100) and colorTempKelvin instead of Zigbee2MQTT's brightness (1-254) and color_temp (mireds), and the switch policy's double press now sends {brightnessPct: 100} . Your lights get the same commands. The old values still work in 5.x, with a warning in the log; change them before 6.0. For example, brightness 64 becomes brightnessPct 25, and color_temp 400 becomes colorTempKelvin 2500 (1,000,000 ÷ mireds). 0% is the dimmest level, not off: send state OFF to switch a light off. Receiver volume is in dB (a Denon's 80 is 0 dB). Send valueDb in volume requests. value on the receiver's 0-98 scale still works in 5.x, with a warning, and stops in 6.0. Saved volume bounds are converted when read; open and save the node to store them in dB. The published volume state and the Home Assistant volume number now show dB, as do the node's volume results and state messages, so update any automation or flow that sets or reads them with 0-98 values. Without a context store, the old retained volume can sit outside Home Assistant's new dB range until the receiver first reports after a restart. The display controller's settings are named by role: TV host, TV pre-shared key, Screen controller host and Projector power meter host (saved as projectorPowerMeterHost ). A flow saved before 5.0 keeps working; open and save the node to store the new name before 6.0, when projectorMeterHost stops being read. No warning is logged for this one. The projector's power can come from any meter or adapter: send msg.display = {kind: \"observed\", device: \"projector\", power: \"on\" | \"standby\" | \"transitioning\"} , or watts . The built-in power meter host is now optional. Without it, wire the new third output (projector power queries) to ask your meter for a reading. Leave output 3 unwired only if your meter reports on its own at least once every Query timeout, even when the power doesn't change: a meter that reports only on a change says nothing while the projector sits steady. Saved wiring on outputs 1 and 2 is kept. Power values are lower case only ( on , standby , transitioning ); a smart plug's own ON or OFF is rejected, so send its watts. A display request fails rather than waiting when a device hasn't reported within Query timeout × Maximum attempts (it's asked again once): the reason is no-reading , naming the device. Before, it waited in discovering. This applies with the built-in hosts too. The screen opens by its own command when no viewing position is set. A display node with no Screen viewing position (new nodes, and flows written without the key) opens the screen with the screen's own open command and confirms it fully open, rather than going to 82%. Nodes saved with a position keep it; a saved position must now be above 0 and at most 100, or empty, or the node won't deploy. Closing always uses the screen's own close command and runs to the end, which also restores a position the screen has lost. A screen with a viewing position but no known position is closed first, then sent to the position; one that has never been calibrated fails with screen-not-calibrated . The display's state events may report the screen's position as null when it reports only open or closed. Theatre recovery now reaches the devices. After the theatre recovers an activity, each device takes on the new request by reading itself, never by commanding: one that matches is ready, and its old manual override clears; one that doesn't reports a manual override once. Before, devices kept the old request, and a flow that recovered on every manual override could loop. Backlighting's ready carries the time of its reading, so a repeated request no longer counts as a fresh reading, and a silent device is reported stale and then not responding. New node: Shelly cover , which connects a Shelly Gen2+ cover to a cover controller over the device's own MQTT API (see \"Covers\"). For code that imports the package's files directly: the display's device transport moved from dist/lib/display-transport to dist/lib/transports/display-transport . Only the nodes are a public interface."
 },
 {
  "title": "Release history",
  "section": "4.0.3",
  "description": "Fixes the theatre state flapping on every scheduled refresh: with an activity settled and ready, backlighting ",
  "url": "release-history.html#403",
  "text": "Fixes the theatre state flapping on every scheduled refresh: with an activity settled and ready, backlighting and room lighting reported themselves as confirming while they re-read their devices, so the theatre published unknown and back, and counted drift each time. A refresh of a ready target now re-reads it without leaving ready, as the display, receiver and source already did. A target that really changes on its own still counts as drift."
 },
 {
  "title": "Release history",
  "section": "4.0.2",
  "description": "Fixes the display controller switching the TV off before the projector was ready: with a source playing, there",
  "url": "release-history.html#402",
  "text": "Fixes the display controller switching the TV off before the projector was ready: with a source playing, there was sound but no picture while the screen opened and the projector warmed up. Projector mode now starts the projector and waits for its warm-up, opens the screen, then puts the TV in standby, so the picture stays up and the TV stays on if the projector fails to start. A request made while the projector is warming up or cooling down now waits for that to finish, so the lamp is no longer left on or toggled mid-warm-up."
 },
 {
  "title": "Release history",
  "section": "4.0.1",
  "description": "Fixes the cover controller ending a move too early when a transport echoes the requested position as soon as t",
  "url": "release-history.html#401",
  "text": "Fixes the cover controller ending a move too early when a transport echoes the requested position as soon as the command is sent, before the motor moves: the cover showed as stopped while it was still travelling, and the travel after it was taken for a person's move. A move now confirms only once the cover has stopped at the target, from a stopped motion report or the same position for the settle time. Set the settle time to at least how often the motor reports while it travels (see Covers)."
 },
 {
  "title": "Release history",
  "section": "4.0.0",
  "description": "Adds cover control, a house schedule, and Home Assistant entities for every publishing node. Check these after",
  "url": "release-history.html#400",
  "text": "Adds cover control, a house schedule, and Home Assistant entities for every publishing node. Check these after upgrading from 3.0: Breaking: theatre recovery never switches a running activity off. After a restart or redeploy with unclear evidence, the activity is reported as unknown and the devices are left alone until the next request. The \"Recovery Off activity\" setting is gone, and a saved value is ignored. The metric recoveriesSafeOff is now recoveriesUnknown (in <base>/metrics , shown as attributes of the \"Transition latency\" sensor), and the event recovery_safe_off is now recovery_unknown . Update any dashboard, template or flow that uses the old names. Breaking: the theatre's readiness moved topics. It is now on <base>/readiness , and its Home Assistant sensor is \"Readiness\". <base>/availability now carries online or offline (see \"Availability\" below). Breaking for areas that aren't identifiers: a room or theatre contract whose area has spaces or other characters now publishes under the lowercase form, for example home/living_room/… instead of home/Living Room/… (see \"Discovery\" below). Without a context store, a restart or redeploy is gentler: a room leaves its lights alone until something names them, motion lighting starts its vacancy countdown, and a theatre device re-learns its activity from the theatre instead of being marked unresponsive. A file context store keeps state across restarts instead. A Catch node fires once per input error, not twice. New nodes: a cover controller for blinds, shutters and curtains, a cover group, a house schedule that sets many rooms' wake and bed times, and a house schedule MQTT node for Home Assistant (see \"Covers\" and \"Room lighting\"). New outputs, off until you switch publishing on: occupancy fusion and the motion policy gain a second output, and the AVR controller a third, for their MQTT state and Home Assistant entities. Saved nodes are unchanged. Home Assistant: availability, entity names that survive area renames, the room's sleep switch and wake and bed times, receiver volume, and cleanup of a deleted node's entities, described under \"Upgrading from 2.x\" below. Other flows can pause motion lighting without changing the user's enable."
 },
 {
  "title": "Release history",
  "section": "3.0.1",
  "description": "Fixes the room lighting controller looping on its own commands when something between it and MQTT out rewrites",
  "url": "release-history.html#301",
  "text": "Fixes the room lighting controller looping on its own commands when something between it and MQTT out rewrites them, for example a function that cuts a styled ON down to {\"state\":\"ON\"} : it took each rewritten command for someone else's and answered with another, without end. It now takes a bare ON or OFF that arrives within 5 seconds of one of its own commands with that power, before that command has come back on the topic, as that command, and restyles a light after someone else's bare ON at most once every 5 seconds. It also no longer marks a light manual when its own command is seen twice. Wire its commands to MQTT out unchanged (see Room lighting)."
 },
 {
  "title": "Release history",
  "section": "Upgrading from 2.x",
  "description": "Version 3.0 changed some behaviour, and later versions added to it. Check these after upgrading from 2.x, alon",
  "url": "release-history.html#upgrading-from-2x",
  "text": "Version 3.0 changed some behaviour, and later versions added to it. Check these after upgrading from 2.x, along with the notes above: Wall switches go through the switch lighting policy node. The motion lighting policy no longer handles them, and ignores switch messages, so rewire any wall switch that feeds a motion node. The room lighting controller now keeps a light that a person set after the room went vacant, instead of the motion node. The motion node's delay message takes seconds, the same unit as its \"Vacancy seconds\" setting; it took minutes before. A redeploy with a changed vacancy delay or lux cutoff now takes effect. Settings are checked when you deploy. An emptied or unusable setting shows \"invalid configuration\", and the node's log says which setting is wrong. A setting your flow saved before it existed still takes its default. No node assumes a room. An empty area is allowed. A node that publishes needs one where it names something: the theatre state contract for its default base topic ( home/<area>/theatre ), and a room lighting controller for the topics it publishes. A theatre state contract added from now on doesn't need one for Home Assistant discovery: its entity IDs then come from its display name. With an area, it suggests that area to Home Assistant, which creates it if no area of that name exists. One saved before needs an area for discovery, as before. A room lighting controller with no area still controls its lights only with state publishing and discovery both off; with either on (or unset, as on a room saved before 3.0), it reports an invalid configuration. MQTT state publishing and Home Assistant discovery are opt-in on the room lighting controller and the theatre state contract. New nodes start with them off. Nodes in a flow saved before 3.0 keep publishing until you untick the setting. Switching discovery off removes the entities from Home Assistant. Discovery goes under the Discovery prefix setting ( homeassistant by default, as in Home Assistant) on both nodes, and every entry names this package and its version as its origin. Topics and IDs use the area in lowercase, with each run of spaces or other characters (anything but letters, digits, _ and - ) as _ : \"Living Room\" publishes under home/living_room/… , and \"living-room\" is unchanged. Names shown in Home Assistant keep the area as you typed it. Entity names. A room lighting controller or theatre state contract you add from now on names its Home Assistant device, unique IDs and discovery topics after its Node-RED node ID ( nrha_<node id>… ), so renaming its area or display name updates the same entities. Nodes in flows saved before this keep naming them after the area, exactly as before, so nothing changes for them in Home Assistant. Either way, the entity ID Home Assistant first gives an entity comes from the area, with - as _ . Importing or pasting a node in the editor keeps its saved settings, including its ID scheme and publishing, so an older node restored from a backup keeps its area-named entities. Only a node added from the palette starts as new. Occupancy fusion can publish too , off unless you switch it on: its occupancy as retained ON / OFF on home/<area>/occupancy/state , with availability, and an occupancy binary sensor in Home Assistant. These go on its new second output, so wire that to an MQTT out node; the first output still feeds the motion policy. The motion lighting policy can publish too , off unless you switch it on: whether this node's motion lighting is enabled and its vacancy delay in seconds ( home/<area>/motion/enabled/state and …/delay/state ), which it also takes from their /set topics, and a switch and a vacancy delay number in Home Assistant. These go on its new second output; the shared global enable is not published. The AVR controller can publish what the receiver reports , off unless you switch it on: power, source and volume, retained under home/<area>/receiver/ , with availability, and Home Assistant power and source sensors and a volume number (see \"Receiver volume ownership\"). These go on its new third output, apart from the receiver commands and the theatre's state. Topics no longer published are cleared. Once the flows have started, and again at its startup message, a node clears any retained topic it published before and no longer does, for example after an area, base topic, discovery prefix or target change. It remembers what it published in its node context, which lasts across deploys and restarts only with a context store configured (see \"Recommended setup\"). Without that record, an occupancy, motion, receiver or house schedule MQTT node named after itself (node-based IDs) that publishes state still clears its own Home Assistant entities it no longer publishes, such as after you switch discovery off; it never clears topics another node could publish. Other old topics, after an area, base topic, discovery prefix or target change, or after you switch publishing off entirely, are cleared only from the record. A node that never gets a startup message keeps clearing its old topics at every start, so to move an area from one older room node to another, send the old node a startup message, or delete it. Send each publishing node its startup message once MQTT out has connected: wire in a Status node. Node-RED's MQTT broker node connects after the flows have started and drops anything it is given before then, without a warning, so what a node announces as the flows start (its availability, discovery and state) is lost on a first start, a full deploy or a restart. Add a Status node whose scope is your MQTT out node and wire it into each publishing node (room, circadian policy, house schedule MQTT, motion, occupancy, cover controller, AVR controller, theatre state contract, Shelly switch, scene). Each time MQTT out shows \"connected\", including after the broker reconnects, the Status node passes it on, and the node takes it as its startup message. Other status messages are ignored, so a Status node watching every node on the flow works too. Since 6.1.0; before that, the examples sent the startup message from an inject node 3 seconds after a deploy, which is lost if the broker takes longer. A node still takes its own startup message (each node's section gives it). From 6.2, choose a Broker on the node instead: it runs its startup on every connect itself, with no Status node. Since 7.0 the Broker is required and a Status node's message isn't used. Removing entities: deleting a node clears its Home Assistant entities and retained state, but only when you deploy with \"Modified nodes\" or \"Modified flows\". On a full deploy (the deploy button's default), Node-RED stops the MQTT out node at the same moment, so the clearing never reaches the broker. Disabling a node or its flow keeps its entities, so they come back unchanged when you enable it again. To remove a node's entities after a full deploy, or to remove the entities of a flow you copied to another Node-RED (the copy's nodes have new IDs, so new entities), delete the device in Home Assistant: Settings → Devices & services → Devices, open the device, then Delete. Home Assistant then clears its retained discovery entry itself. Availability: each publishing node sends a retained online once the flows have started (and again at its startup message) and offline when it stops, on home/<area>/lighting/availability (room) or <base>/availability (theatre), and its Home Assistant entities follow it. These get through on a deploy of the node on its own (\"Modified nodes\" or \"Modified flows\"), while the MQTT connection stays up. On a full deploy, a restart or a shutdown, Node-RED stops the MQTT out node at the same moment and reconnects to the broker afterwards, so set the MQTT broker node's Birth message to online , and its Close message and Will message (which covers crashes) to offline , all retained, on the same topic; with several publishing nodes, the broker can cover one of them. With discovery on, each publishing node also announces its Home Assistant entries once the flows have started, just before its online , and again at its startup message. The theatre's readiness ( unknown , available , degraded or unavailable ), which used <base>/availability before, is now on <base>/readiness ."
 },
 {
  "title": "Upgrade to 8.0",
  "description": "A checklist for 8.0: each compatibility rule it removes, how to tell whether your flows use it, and what to change before upgrading; and the heating Target.",
  "url": "upgrade-8.html",
  "text": "What to change in your flows before moving from 7.x to 8.0: 8.0 removes the compatibility 7.x kept for older flows, so do each step on 7.x, where the old way still works and each node already says what to change."
 },
 {
  "title": "Upgrade to 8.0",
  "section": "What changes",
  "description": "7.x kept older flows working: it read settings saved by older versions, refused inputs 7.0 removed with a mess",
  "url": "upgrade-8.html#overview",
  "text": "7.x kept older flows working: it read settings saved by older versions, refused inputs 7.0 removed with a message naming what to send instead, and kept the node names 7.0 replaced. 8.0 removes that. A flow that still relies on one of them needs the change below before you upgrade. Nothing is dropped silently. A node that 8.0 can no longer read shows invalid configuration with what to do, and an input it no longer takes is refused, with a warning once per deploy and a note on its status. On 7.x, each node already warns about what 8.0 removes: deploy on the latest 7.x and read the debug sidebar and each node’s status."
 },
 {
  "title": "Upgrade to 8.0",
  "section": "Before you upgrade, on 7.x",
  "description": "Replace nodes still using their old names. How to tell: a node on the canvas labelled renamed · … , or a warni",
  "url": "upgrade-8.html#checklist",
  "text": "Replace nodes still using their old names. How to tell: a node on the canvas labelled renamed · … , or a warning that a node was renamed in 7.0. What to do: open it and choose Replace this node , or Replace all . In 8.0 the old names aren’t registered: Node-RED shows them as unknown types and won’t start the flow until they’re replaced. Open and deploy every node that has no Publish choice saved. How to tell: a publishing node (room, occupancy, motion, circadian, scene, cover, receiver) that still has the older publishState and discovery settings, which a node saved before the Publish choice has. What to do: open it, check Publish is what you want, and deploy, so the choice is saved. In 8.0 a node with neither publishes nothing (Publish not set is off), and one with publishState or discovery switched on and no Publish is an invalid configuration: re-save this node . A room saved this way published by default; it no longer does. Give every device node a Broker. How to tell: a zigbee2mqtt light or cover, or a shelly cover or switch, whose dialog says it reached its device through MQTT in and out nodes. What to do: choose its Broker and delete the MQTT in and out nodes around it. Move a room’s lights to light adapters. How to tell: a room whose Targets JSON names a light’s stateTopic or commandTopic , or that still has circadian settings (it has been invalid since 6.0). What to do: give each light a light adapter (a zigbee2mqtt light, or your own on the light contract), keep only its id in Targets JSON, and use a circadian lighting policy for styling. In 8.0 a target with topics is still an invalid configuration, and circadian settings on a room are ignored. Send light values in the contract’s units. How to tell: a warning about light values in brightness (1–254) or color_temp (mireds), or about fields the light contract doesn’t name. What to do: send brightnessPct (0–100), colorTempKelvin , colour {hue, saturation} and transitionSeconds , in intents and activity lighting profiles. In 8.0 anything else is left out, with one warning. Drive the receiver through its device node, in dB. How to tell: a receiver controller warning that Denon text was removed, or that a volume request used value (0–98), or one with no dB bounds. What to do: add a denon avr node between the controller and the receiver, set Minimum volume (dB) and Maximum volume (dB) , and send valueDb . In 8.0 the Receiver commands setting is gone (the neutral contract is the only one), a volume request without valueDb is rejected, and a flow with only 0–98 bounds stays an invalid configuration. Reach the display’s devices through device nodes. How to tell: a display controller warning that its TV, screen or power meter host is ignored, or that Projector power by toggle was removed. What to do: wire a sony bravia, a cover node for the screen and a power meter node (such as shelly power) to its device output and back, and a broadlink ir node for the projector, then clear the hosts. In 8.0 the hosts and the Projector power choice are gone: the projector is always driven by set_power . Drive the backlight as a light. How to tell: a backlighting controller warning about backlighting device messages, or a wled node warning about msg.backlightingCommand . What to do: give the backlight’s node (such as wled) a Target, give the controller the same Target, and wire them to each other. In 8.0 the Drives setting is gone, and a backlighting controller with no Target is an invalid configuration. Send each policy its own messages. How to tell: warnings about global-enabled , a device’s own report on source light , a device’s report as occupancy’s payload or the switch policy’s action, or an enable input such as \"on\" . What to do: send area-enabled to each motion policy, wire a light’s msg.light reading, send occupancy true or false (the sensor nodes do), give the switch policy {action} alone (a zigbee2mqtt button node does), and send enables as true or false . In 8.0 these are refused, each with one warning: the wording no longer names a version. Change the heating’s Setpoint and Scheduled setpoint in Home Assistant. How to tell: a dashboard card or automation that uses the heating node’s Setpoint number or Scheduled setpoint sensor. What to do: after upgrading, use the Target number in place of Setpoint (changing it on auto holds the new target until the schedule’s next change), and the Target with Next schedule change in place of Scheduled setpoint. The node clears the old entities from Home Assistant itself. See When you upgrade from 7.x ."
 },
 {
  "title": "Upgrade to 8.0",
  "section": "What stays",
  "description": "Entity IDs named after the area. A room or theatre state contract with no ID scheme set keeps its area-named H",
  "url": "upgrade-8.html#unchanged",
  "text": "Entity IDs named after the area. A room or theatre state contract with no ID scheme set keeps its area-named Home Assistant entities, and area stays a choice for a room. Nothing to do. Settings a flow saved before they existed. A node saved without a setting it has now (a scene’s End below, a receiver’s retries, say) still reads it as its default."
 },
 {
  "title": "Upgrade to 8.0",
  "section": "Going back to 7.x",
  "description": "Because each step above is made on 7.x first, flows that run on 8.0 also run on 7.x. To go back: Stop Node-RED",
  "url": "upgrade-8.html#going-back",
  "text": "Because each step above is made on 7.x first, flows that run on 8.0 also run on 7.x. To go back: Stop Node-RED and install 7.10.0. In your Node-RED user directory, run npm install @avantics/node-red-home-automation@7.10.0 . The palette manager installs only the newest version. Restore the context folder you copied , with a persistent store only. Put back the copy from before the upgrade: state 8.0 saved isn’t meant for 7.x. Without a copy, each node starts as it does with nothing saved. Then start Node-RED. Change the heating entities back in Home Assistant. 7.x announces the heating node’s Setpoint and Scheduled setpoint again, so dashboard cards and automations changed to use Target need changing back. 7.x doesn’t know the Target, so it doesn’t clear it: if Home Assistant still shows it, delete it there. Nothing 8.0 removed is needed on 7.x: what 7.x still accepts, your flows no longer use."
 },
 {
  "title": "Upgrade to 8.0",
  "section": "With a persistent context store",
  "description": "If Node-RED keeps node context on disk ( contextStorage in its settings), 8.0 no longer reads some runtime sta",
  "url": "upgrade-8.html#saved-state",
  "text": "If Node-RED keeps node context on disk ( contextStorage in its settings), 8.0 no longer reads some runtime state saved by much older versions: a room’s light holds and manual markers from before 6.1, activity lighting’s applied lights, a receiver’s volumes saved before 5.0, and requests that were pending. Each starts again as a node does with nothing saved: a light may be released, or a request asked for again. Nothing is sent that wasn’t asked for."
 },
 {
  "title": "Upgrade to 7.0",
  "description": "One short recipe for each path 7.0 removes, what to do on 6.8 before upgrading, clearing stale Home Assistant state, and replacing renamed nodes.",
  "url": "upgrade-7.html",
  "text": "What to change in your flows to move from 6.x to 7.0: do it on 6.8, where every replacement already works, then upgrade and check what each node still tells you."
 },
 {
  "title": "Upgrade to 7.0",
  "section": "What changes",
  "description": "7.0 removes what 6.x deprecated. Every node that talks MQTT does so only through its Broker , the display and ",
  "url": "upgrade-7.html#overview",
  "text": "7.0 removes what 6.x deprecated. Every node that talks MQTT does so only through its Broker , the display and AVR controllers reach their devices only through device nodes, the backlighting controller drives its backlight only as a light, and the policies take only their own messages, not a device’s raw report. Node types also get new names, which one click in the editor applies. Nothing is removed silently. A node that still uses a removed path keeps doing the rest of its job, warns once per deploy in the debug sidebar and the log, and adds a short note to its status that says what to do. A device node with no Broker has nothing left to do, so it shows invalid configuration ."
 },
 {
  "title": "Upgrade to 7.0",
  "section": "Before you upgrade, on 6.8",
  "description": "Every replacement below already works on 6.8, and 6.8 warns about every path 7.0 removes. Change your flows th",
  "url": "upgrade-7.html#before",
  "text": "Every replacement below already works on 6.8, and 6.8 warns about every path 7.0 removes. Change your flows there, where the old path still works while you move off it. Update to the latest 6.8 and deploy. Read the warnings in the debug sidebar and each node’s status. They are your checklist: the table below says which recipe each one needs. Choose a Broker first. Give every node that talks MQTT its Broker, as in a device node and a publishing node . A node upgraded without one can’t publish that it is offline, so Home Assistant keeps showing its last 6.x state as if it were current. See clear stale Home Assistant state . Follow the recipe for each warning. Deploy and check again until no node warns. Calibrate the projector screen if your theatre has one on a Shelly. See the screen . Upgrade, and check again. Pin the version, as on Releases and upgrading . After the first deploy on 7.0, look for nodes marked invalid and for the status notes in the recipes. Then replace the renamed nodes . What 6.8 shows, and the recipe for it On the node’s status in 6.8 Recipe choose a Broker before upgrading: 7.0 requires one A device node , a publishing node or a Status node , as its warning says topic by wire is deprecated Set topics sent by wire wired device topic ignored Device topics sent by wire Denon text is deprecated The receiver’s Denon text power toggle is deprecated (or in a list, … are deprecated ) The projector’s power toggle TV host is deprecated The TV host screen host is deprecated The screen host meter host is deprecated The projector meter host backlighting messages are deprecated The backlight global-enabled is deprecated global-enabled light payload is deprecated A light’s own report into motion device payload is deprecated A device’s report into occupancy fusion device report is deprecated A button’s report into the switch policy In the log only: lighting values the light contract doesn't name were passed to the light as they are Light values the contract doesn’t name"
 },
 {
  "title": "Upgrade to 7.0",
  "section": "Clear stale Home Assistant state",
  "description": "A node with a Broker sends a retained offline as it stops and its state as it starts, so Home Assistant always",
  "url": "upgrade-7.html#stale-state",
  "text": "A node with a Broker sends a retained offline as it stops and its state as it starts, so Home Assistant always shows what is current. A node that published through MQTT out nodes in 6.x, and reaches 7.0 without a Broker, publishes nothing at all: Home Assistant keeps its last 6.x state and shows it as online. Best: choose the Broker on 6.8, before upgrading. Then nothing goes stale. Set the MQTT broker node’s birth and close messages too, as on Install , so offline gets through when Node-RED restarts. Already upgraded: choose its Broker now and deploy. The node publishes its state and availability again as the broker connects, replacing what Home Assistant showed. A node you no longer want published Delete its device in Home Assistant: Settings → Devices & services → Devices , open the device, then Delete . Home Assistant clears its retained discovery entry itself. Its old state topics stay on the broker; to remove one, publish an empty retained message on it with an MQTT client, for example mosquitto_pub -r -n -t 'home/<area>/<topic>' ."
 },
 {
  "title": "Upgrade to 7.0",
  "section": "MQTT goes through the Broker",
  "description": "The Broker is Node-RED’s own MQTT broker config node, the one MQTT in and out nodes use. A node with one subsc",
  "url": "upgrade-7.html#broker",
  "text": "The Broker is Node-RED’s own MQTT broker config node, the one MQTT in and out nodes use. A node with one subscribes, publishes and runs its startup each time the broker connects (the circadian lighting policy and the scene start as the flows start, and only announce on a connect), so the MQTT in, MQTT out and Status nodes around it can go. A device node with no Broker You see invalid configuration , and in the log invalid configuration: choose its MQTT broker: 7.0 requires one for nodes that talk MQTT . This applies to the zigbee2mqtt light, cover, sensor, power and button nodes, the shelly cover, switch and power nodes, wled, Everything Presence One and Apollo R PRO-1. Add Open the node and choose its Broker . The editor offers the first broker in your flows. Delete The MQTT in node on the device’s topics wired into it, and the MQTT out node on its first output. On the zigbee2mqtt light and cover and the shelly cover and switch, that first output is unused since 7.0: Replace drops it and its wire, and moves the later wires down a port. A publishing node with no Broker You see not publishing: choose a Broker after the node’s own status, and a warning that it publishes nothing and reads no set topics. The node keeps doing its job: a room still controls its lights. This applies to the room lighting controller, circadian lighting policy, motion lighting policy, occupancy fusion, scene, cover controller, AVR controller, house schedule MQTT and theatre state contract, when Publish is not Don’t publish . Add Choose its Broker . Or, if you don’t want it in Home Assistant, set Publish to Don’t publish , and remove what it published . Delete The MQTT out node it fed. Where the publication output was the node’s last, 7.0 removes it and the editor drops its wires: the circadian, motion and occupancy nodes and the theatre state contract now have one output, the scene and AVR controller two, the cover controller three, and the house schedule MQTT node none. The room lighting controller’s first output is unused since 7.0: Replace drops it and its wire. A Status node for the startup You see Status node not used , and a warning: a Status node's message isn't used: since 7.0 a node runs its startup as its Broker connects (the circadian lighting policy and the scene, as the flows start). Remove the Status node . Delete The Status node, once the node has its Broker. Set topics sent by wire You see topic by wire not used , and a warning that names the topic and the message to send instead. Delete The MQTT in node on the node’s set topics. Home Assistant’s controls reach the node through its Broker. Wire Where your own flow changed a setting by publishing to the set topic, send the node’s own message instead, below. Each does what the topic does. The message to send instead of a set topic Node Set topic Send instead Motion lighting policy …/motion/enabled/set , …/motion/delay/set msg.source = \"area-enabled\" with true or false , or \"delay\" with seconds, in msg.payload Circadian lighting policy …/circadian/set , …/sleep/set , …/wake-time/set , …/bed-time/set msg.lighting = {kind: \"circadian\"} or {kind: \"sleep\"} with enabled , or {kind: \"schedule\", wakeTime, bedTime} House schedule MQTT …/schedule/wake-time/set , …/schedule/bed-time/set msg.lighting = {kind: \"schedule\", wakeTime, bedTime} Cover controller …/cover/<name>/set , …/position/set msg.payload \"open\" , \"close\" , \"stop\" or a position AVR controller …/receiver/volume/set msg.avr = {kind: \"volume\", requestId, mode: \"absolute\", valueDb} Scene …/scene/<name>/set msg.scene = {kind: \"start\"} or {kind: \"end\"} Theatre state contract <base>/request msg.theatre = {kind: \"request\", requestId, activity} Device topics sent by wire You see wired device topic ignored , and a warning that the node reads its device’s topics itself. A device node with a Broker has not acted on these since 6.6. Delete The MQTT in node wired into it. Send the node only its own messages, such as msg.light or msg.cover ."
 },
 {
  "title": "Upgrade to 7.0",
  "section": "Theatre devices",
  "description": "The display and AVR controllers no longer reach a device themselves. Each device is a device node, wired from ",
  "url": "upgrade-7.html#theatre",
  "text": "The display and AVR controllers no longer reach a device themselves. Each device is a device node, wired from the controller and back into it. The editor doesn’t switch a controller over for you: switched without its new node and wires, the receiver or projector would get commands nothing answers. The receiver’s Denon text You see On the AVR controller, a status ending receiver: add a denon avr node, then set Receiver commands to neutral , and the receiver gets nothing. Its state, volume and Home Assistant carry on. A Denon line still wired in shows Denon text not read . Add A denon avr node with the receiver’s Host . Copy the input codes from the controller’s Sources into the denon avr node’s Sources , for example {\"media\": \"SAT/CBL\", \"games\": \"GAME\"} . The receiver takes one telnet client at a time: turn off Use telnet in Home Assistant’s Denon AVR integration if it is on. Wire The controller’s output 1 into the denon avr node, and its output back into the controller. Then set the controller’s Receiver commands to Neutral . Delete The TCP nodes the controller wrote to and read from. The projector’s power toggle You see On the display controller, a status ending projector: wire broadlink ir to its device output, then set Projector power to set power , and the projector gets nothing. The TV and the screen carry on. Its device output is its last: output 3 on a node saved before 7.0, output 2 once you replace it. Wire The broadlink ir node from the device output instead of output 1, and its output back into the controller. If your projector asks you to confirm switching off, set the broadlink ir node’s Confirm press after . Then set the controller’s Projector power to set_power . Delete The wire from output 1, which is unused since 7.0. Replace drops that output. The TV host You see On the display controller, TV host: add a sony bravia node on its device output . The saved host is ignored. Add A sony bravia node with the TV’s Host , and enter the TV’s Pre-shared key on it: the key on the display controller isn’t carried over. Wire The device output into the sony bravia node, and its output back into the controller. Delete Clear TV host on the controller. The dialog shows a saved host only so you can clear it. The screen host You see On the display controller, screen host: add a shelly cover node on its device output . The saved host is ignored. Add Turn on MQTT on the Shelly, with your broker, and note its topic prefix. Add a shelly cover node with that MQTT topic prefix and your Broker. Wire The device output into the shelly cover node, and its readings output (its last) back into the controller. Delete Clear Screen controller host on the controller. The screen must be calibrated. Through its cover node the screen moves to positions, so it must be calibrated in the Shelly app. A screen that isn’t fails every display request with reason not-calibrated , and the shelly cover node shows not calibrated: calibrate it in the Shelly app; that needs power metering . A Shelly calibrates only on a channel that meters power. A screen it can’t meter, for example one behind the screen’s own motor controller, can’t be calibrated, and 7.0 can’t drive it: move it to a metered channel. The projector meter host You see On the display controller, meter host: add a shelly power node on its device output . The saved host is ignored. Add Turn on MQTT on the Shelly, with your broker. Add a shelly power node with its MQTT topic prefix and your Broker, and set Switch ID to 1 : the host read switch 1. A zigbee2mqtt power node for a Zigbee plug works the same way. Wire The device output into the power node, and its output back into the controller. Delete Clear Projector power meter host on the controller. The backlight You see On the backlighting controller, a status ending backlight: wire a light to output 1, then set Drives to a light , and the backlight gets nothing, so a theatre request fails for it. A reading on the old messages still wired in shows backlighting readings not used: wire the light back . A wled node from 6.x has no Target , so it shows invalid configuration , and the log reads invalid configuration: its Target is required since 7.0 . Once it has one, a backlighting command still sent to it shows backlighting command not used: send msg.light . Add Open the wled node, or the backlight’s other light node, and give it a Target : the light’s id, for example tv-backlight . The wled node can’t start without one. Wire The controller’s output 1 into the light’s node, and its output back into the controller. Then set the controller’s Drives to a light , with the same Target . Delete Anything else that sent or read the old backlighting messages. The theatre’s own requests to the controller are unchanged. A backlight isn’t a room light. Any light can now be a backlight, but don’t also put it in a room’s Targets JSON: the room would restyle it and switch it off on vacancy, against the theatre. A room that has one warns once and shows backlight in this room . Remove it from the room, or give the backlighting controller a light of its own."
 },
 {
  "title": "Upgrade to 7.0",
  "section": "Policy inputs",
  "description": "The policies take their own messages, not a device’s raw report. The sensor, button and light nodes already se",
  "url": "upgrade-7.html#policies",
  "text": "The policies take their own messages, not a device’s raw report. The sensor, button and light nodes already send those messages. global-enabled You see On a motion lighting policy, global-enabled not used: send area-enabled . A false left in global context by 6.x is ignored, so motion runs again, and the policy shows global-enabled false ignored: send area-enabled . Wire Send msg.source = \"area-enabled\" with msg.payload true or false to each policy, for example from one inject or switch fanned out to all of them. Send false to each policy that should stay off. Delete The flow that sent global-enabled , and MOTION_ENABLED_STATE in the Context sidebar’s global context. A light’s own report into motion You see On a motion lighting policy, light payload not used: wire msg.light . A light reported off no longer cancels the vacancy timer. Wire The light’s msg.light reading: from its light node, or from the room lighting controller’s readings output (its last: output 3 on a node saved before 7.0, output 2 once replaced). Delete The flow that set msg.source = \"light\" on the device’s own report. A device’s report into occupancy fusion You see On occupancy fusion, device payload not used: send true or false , for a payload such as {occupancy: true} . Add A sensor node, which sends true or false : zigbee2mqtt sensor , Everything Presence One or Apollo R PRO-1 . Or a change node that sets msg.payload to the boolean. Delete The MQTT in node on the sensor, once the sensor node has its Broker. A button’s report into the switch policy You see On a switch lighting policy, device report not used: send {action} , for a switch-action payload with the device’s whole report beside its action. Add A zigbee2mqtt button node, which sends {action} alone. Or a change node that keeps only the action. Delete The MQTT in node on the button, once the button node has its Broker. Light values the contract doesn’t name You see On a room lighting controller, unnamed light fields left out . The rest of the intent is acted on, without those values. Change Use the named fields in intents, scenes and activity lighting profiles: brightnessPct , colorTempKelvin , colour as {hue, saturation} and transitionSeconds , in place of a device’s own brightness , color or transition . An effect, such as blink , has no named field yet, so it is left out."
 },
 {
  "title": "Upgrade to 7.0",
  "section": "Replace renamed nodes",
  "description": "Node types gain their kind in their name, so device, lighting and theatre nodes list together: home-z2m-light ",
  "url": "upgrade-7.html#renames",
  "text": "Node types gain their kind in their name, so device, lighting and theatre nodes list together: home-z2m-light becomes home-device-z2m-light , for example. A node saved under its old name keeps working through 7.x. It shows renamed · before its label on the canvas, the old names are hidden from the palette, and each deploy logs renamed in 7.0 to <new type>: it still works through 7.x, and 8.0 removes the old name . Finish the recipes above first. They name each port by what it carries, so they work before or after replacing. Open any renamed node. Its dialog opens with a banner, This node type was renamed to … in 7.0. It still works through 7.x, and 8.0 removes the old name , and the buttons Replace this node and Replace all , which counts the renamed nodes in your flows. Choose Replace all. Each node becomes its new type in place: the same id, settings, position, group, Broker, credentials (such as the TV’s pre-shared key), saved state and wires. Its Home Assistant entities don’t change, as they are named after its id or area, not its type. Nodes inside a subflow are replaced too. A notice says how many were replaced: Replaced 12 renamed nodes. Deploy to apply. Unlock any locked flow, and replace again. Nodes on a locked flow are left as they are, and the notice counts them: …; 2 on a locked flow left as they are: unlock it and replace again . Deploy. If something looks wrong before you deploy, one undo puts every replaced node, port and wire back. Six nodes lose their first output, which is unused since 7.0. Replace drops that output’s wire and moves the later wires down a port, so each stays on the same kind of message: Outputs after Replace Node Saved before 7.0 Once replaced Room lighting controller 1 unused · 2 light commands · 3 readings 1 light commands · 2 readings Zigbee2MQTT light, Zigbee2MQTT cover, shelly cover 1 unused · 2 readings 1 readings Shelly switch 1 unused · 2 switch messages · 3 readings 1 switch messages · 2 readings Display controller 1 unused · 2 state and results · 3 device output 1 state and results · 2 device output Replace is also in the editor’s action list, as home:replace-renamed-nodes . A flow saved or exported after replacing uses the new names, which 6.x doesn’t know. In a flow you import or write by hand, use the new names. 8.0 removes the old ones. Renamed node types 6.x type 7.0 type home-z2m-light home-device-z2m-light home-z2m-cover home-device-z2m-cover home-z2m-sensor home-device-z2m-sensor home-z2m-power home-device-z2m-power home-shelly-switch home-device-shelly-switch home-shelly-cover home-device-shelly-cover home-shelly-power home-device-shelly-power home-wled home-device-wled home-sony-bravia home-device-sony-bravia home-everything-presence-one home-device-everything-presence-one home-apollo-r-pro-1 home-device-apollo-r-pro-1 home-room-lighting-controller home-lighting-room-controller home-occupancy-fusion home-lighting-occupancy home-motion-lighting-policy home-lighting-motion-policy home-switch-lighting-policy home-lighting-switch-policy home-circadian-lighting-policy home-lighting-circadian-policy home-scene home-lighting-scene home-display-mode-controller home-theatre-display-controller home-avr-controller home-theatre-avr-controller home-source-capability-controller home-theatre-source-controller home-backlighting-controller home-theatre-backlighting-controller home-activity-lighting-controller home-theatre-lighting-controller Unchanged: the cover controller, cover group, theatre activity controller, theatre state contract, house schedule and house schedule MQTT, and the nodes added in 6.6 to 6.8, which already have their new names (broadlink ir, denon avr, zigbee2mqtt button)."
 },
 {
  "title": "Roadmap",
  "description": "The public progress record: released components and the milestone roadmap.",
  "url": "roadmap.html",
  "text": "What is complete, next and planned. Milestone badges report delivery progress; release badges show what the package includes."
 },
 {
  "title": "Roadmap",
  "section": "Component roadmap",
  "description": "Milestone badges report delivery progress, independently of the release badges in the portfolio below. Candida",
  "url": "roadmap.html#milestones",
  "text": "Milestone badges report delivery progress, independently of the release badges in the portfolio below. Candidate components keep transport, policy, observed state and recovery explicit before joining the package. Milestone complete Contract examples Transport-neutral examples cover room lighting, occupancy, switch gestures, source readiness, volume ownership and coordinated activities. Milestone complete Volume ownership Absolute and relative requests share one bounded command owner, confirm from fresh evidence and preserve external adjustments. Milestone complete Switch-state observability Wall-input reducers preserve restart baselines, distinguish retained replay, refresh duplicate evidence and expose freshness or explicit unavailability. Milestone complete Home Assistant integration Home Assistant is an optional view and control panel: each node can publish its state and announce entities, and Home Assistant controls send MQTT messages that the nodes act on, never commands to devices. Entities report availability, keep stable identifiers through renames, and are cleaned up when their node is removed. The circadian lighting policy exposes circadian and sleep switches, and the house schedule its wake and bed times; occupancy, motion, receiver volume, covers and scenes have their own entities. Milestone complete Blind and cover control Covers have their own nodes. A cover controller owns one blind, shutter or curtain motor: positions and named presets, open/close-only motors judged honestly from what they report, a moving signal other policies can react to, and a person's move left where they put it. A cover group moves several covers as one and says which confirmed. Each cover can also appear in Home Assistant as a cover entity, whose controls come back to the cover node as requests. Milestone complete Device-agnostic core Decision logic is separate from devices. Controllers speak a neutral vocabulary of requests and observations, with lighting in percent and kelvin, colour as hue and saturation, and receiver volume in dB; device protocols sit in device nodes. The receiver, the projector, the display, lights, motion, occupancy and wall buttons all reach their controllers through neutral messages, and each older device-shaped input still works but warns, until the next major version removes it. Defaults name no rooms or devices, and powered devices are judged from observed power, read from any meter or adapter. Milestone complete Scenes with restore A scene holds a room's lights on or off and pauses motion lighting. Ending it, by request, a safety timer or a trigger, hands back every light: one the room was running returns to the room, and one that was off or set by hand gets its values back. A person's change during the scene is kept. Scenes stack: the newest holds shared lights and hands them back to the one beneath. Milestone complete Device adapters Small device nodes that connect the controllers to real devices over MQTT or the device’s own local API, without function nodes: Zigbee2MQTT lights, covers, sensors and power meters; Shelly covers, switches and power meters; ESPHome presence sensors; Zigbee2MQTT buttons and remotes; a WLED backlight; a Sony Bravia TV; a Denon or Marantz receiver; and a Broadlink IR blaster. Each adapter knows one kind of device, and the controllers stay device-neutral. New device nodes now arrive with the capability that needs them. Milestone complete Adaptive covers A cover comfort policy decides where each cover should be, from the sun on its window, the room’s and outdoor temperatures, the window’s contact and the house’s wake and bed times, and asks the cover node to move only when that changes. A person’s move is respected until the next phase, restarts read the cover before anything moves, a dead window sensor never raises a closed blind, and the policy starts in a dry run. Milestone complete Alerts Alert policies notice what a person should hear about, in a neutral alert message: a Zigbee device offline or low on battery, a door or window left open too long, a leak (urgent, and latched until a person clears it) and an appliance that has finished. An alert hub says each once, holds it through flapping, repeats it by severity until acknowledged and keeps quiet overnight, with one summary at wake. An ntfy sender puts its notifications on phones, and Home Assistant shows the active alerts. Next Heating and hot water control Time-limited boosts for heating and hot water, asked for by policies and confirmed from what the receiver reports, then handed back to the thermostat&#8217;s own schedule. Hot water can boost when a cylinder probe says it is cold. Safety floors keep the house above a frost temperature and the cylinder reaching its hygiene temperature, and every policy starts in a dry run that says what it would do. Planned Water irrigation Run garden zones from schedules and soil or rain evidence, one valve owner per zone. Each run is bounded, confirmed from the valve's observed state, and skipped or cut short when rain or moisture says it isn't needed. A person's manual run takes over until it ends. Planned House modes One place for the state of the whole house, such as home, away, bedtime and asleep, and the first time someone is about each day. Rooms, motion lighting and covers follow the mode without a flow of their own for each, a person can change it from a button or Home Assistant, and leaving the house switches everything off and confirms it did. Later Humidity-driven ventilation Run extractor fans in bathrooms and kitchens from a rise in humidity and stop them once it falls back, with a bounded run time, a manual boost and a short overrun. Later Water leak protection Close a main water valve when a leak sensor trips and confirm it closed from the valve's observed state. The alarm stays latched until a person clears it, and an unconfirmed close is reported, never assumed. Later Heating and climate Hold each room at a scheduled temperature from observed temperature and valve state. A person's manual change wins until the next schedule step, and an open window pauses heating instead of fighting it. Later Energy-aware scheduling Run deferrable loads, such as a dishwasher, water heating or vehicle charging, in the cheapest or greenest window from tariff or solar data, finishing before a deadline the user sets. Later Grouped audio Model membership, synchronization and partial failure without hiding which players are unavailable."
 },
 {
  "title": "Roadmap",
  "section": "Component portfolio",
  "description": "Portfolio badges show whether a capability is released in the package. Roadmap badges show delivery state. Com",
  "url": "roadmap.html#components",
  "text": "Portfolio badges show whether a capability is released in the package. Roadmap badges show delivery state. Components share explicit ownership, semantic commands, observed completion and bounded recovery. Released Home-theatre orchestration Capability milestone A latest-request-wins activity controller coordinates display, receiver, source, lighting and backlighting target owners without embedding transport-specific commands. Fresh observations gate completion Stale generations are inert Recovery and manual ownership are explicit Read the capability reference → Released Media-player readiness Source policy Gate source completion on fresh availability, active-device, application or playback evidence without moving transport logic into orchestration. Configurable readiness depth Application and playback evidence Honest waiting and unavailable outcomes Released Volume ownership Receiver policy One AVR controller coordinates bounded absolute and relative volume requests without fighting later physical adjustments. Rapid relative input accumulates Configured half-step safety bounds Fresh observation confirms and releases ownership Released Contract examples Consumer reference Run deterministic, transport-neutral examples for occupancy, lighting, switch gestures, source readiness, volume ownership and coordinated activities. Real reducer execution Synthetic configuration Asserted consumer-visible invariants Explore the executable contracts → Released Room lighting control Lighting policies One room controller owns adaptive output while independent switch, motion, schedule and activity policies emit semantic intent. Circadian brightness and colour temperature Per-target manual ownership Reducer-owned duplicate and retained-state handling Restart baseline, freshness and availability evidence Independent switch gestures and occupancy policy Released Occupancy fusion Sensor policy Combine motion triggers with optional presence hold while preserving unknown sensor states and preventing one source from clearing another. Released Circadian lighting Lighting policy A circadian lighting policy sends rooms a style that follows the day, from a shared house schedule, with sleep and wake handled as their own states. Released Blind and cover control Cover policies A cover controller owns one motor’s moves, confirmed from what it reports, and a cover group moves several as one. Read the guide → Released Scenes with restore Lighting policy A scene holds a room’s lights and pauses motion lighting, then hands every light back as it was when it ends. Read the guide → Released Device adapters Device nodes Device nodes for Zigbee2MQTT, Shelly, ESPHome, WLED, Sony Bravia, Denon and Broadlink devices turn each device’s own messages into the controllers’ neutral readings and commands. Read the guide → Released Adaptive covers Cover policy A cover comfort policy keeps a room cool in summer and warm in winter with one cover, from the sun’s position at a home location, temperatures and the window’s contact, with a dry run and a Home Assistant switch and reason. Released Alerts Alert policies Device health, open too long, leak and appliance finished policies raise and clear neutral alerts; an alert hub deduplicates, repeats until acknowledged and keeps quiet overnight; an ntfy sender delivers them to phones. Released Metrics, traces and objectives Operational evidence Bounded traces and rolling outcome evaluation expose transition latency, retries, fallbacks, target availability and actionable failure."
 },
 {
  "title": "Roadmap",
  "section": "Public boundary",
  "description": "Pages and repository documentation describe source code and generalized behavior only. Credentials, addresses,",
  "url": "roadmap.html#boundary",
  "text": "Pages and repository documentation describe source code and generalized behavior only. Credentials, addresses, coordinates, entity identifiers, flow exports, installation inventory and operational records remain outside this repository."
 }
];
