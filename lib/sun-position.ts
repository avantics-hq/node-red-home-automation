"use strict";

// Where the sun is, for a place on Earth and an instant, and when it rises and
// sets. Written here from the equations NOAA publishes for its solar
// calculator (low-precision forms of Meeus, Astronomical Algorithms, ch. 25
// and 28): a few hundredths of a degree, and within a minute for rise and set,
// for years near our own. Everything is in UTC: local time and daylight saving
// never enter, so a clock change can't move the sun.

export interface Place {
  // Degrees, north positive.
  latitude: number;
  // Degrees, east positive.
  longitude: number;
}

export interface SunPosition {
  // Degrees above the horizon, geometric: where the sun's centre is.
  elevation: number;
  // As seen through the atmosphere, which lifts the sun near the horizon
  // (about half a degree at the horizon, nothing overhead).
  apparentElevation: number;
  // Degrees clockwise from true north: 90 east, 180 south, 270 west.
  azimuth: number;
}

export interface SunDay {
  // UTC milliseconds; null when the sun doesn't rise or set that day.
  sunrise: number | null;
  sunset: number | null;
  // The sun at its highest, UTC milliseconds.
  solarNoon: number;
  // "day" when it stays up all day, "night" when it stays down; otherwise
  // null. On the first or last day of either, only one of sunrise and sunset
  // is null.
  polar: "day" | "night" | null;
}

const DAY_MS = 86_400_000;
const rad = (degrees: number) => (degrees * Math.PI) / 180;
const deg = (radians: number) => (radians * 180) / Math.PI;
const wrap360 = (degrees: number) => ((degrees % 360) + 360) % 360;

// The sun's declination and the equation of time (minutes), at an instant.
function solarTerms(utcMs: number): {declination: number; equationOfTime: number} {
  // Julian centuries since J2000.0.
  const t = (utcMs / DAY_MS + 2440587.5 - 2451545) / 36525;
  const meanLongitude = wrap360(280.46646 + t * (36000.76983 + t * 0.0003032));
  const meanAnomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const m = rad(meanAnomaly);
  const centre = Math.sin(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(2 * m) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * m) * 0.000289;
  const omega = rad(125.04 - 1934.136 * t);
  const apparentLongitude = rad(meanLongitude + centre - 0.00569 - 0.00478 * Math.sin(omega));
  const meanObliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliquity = rad(meanObliquity + 0.00256 * Math.cos(omega));
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(apparentLongitude));
  const y = Math.tan(obliquity / 2) ** 2;
  const l0 = rad(meanLongitude);
  const equationOfTime = 4 * deg(y * Math.sin(2 * l0) - 2 * eccentricity * Math.sin(m) +
    4 * eccentricity * y * Math.sin(m) * Math.cos(2 * l0) - 0.5 * y * y * Math.sin(4 * l0) - 1.25 * eccentricity * eccentricity * Math.sin(2 * m));
  return {declination: deg(declination), equationOfTime};
}

// The atmosphere's lift at a geometric elevation, in degrees (NOAA's fit).
function refraction(elevation: number): number {
  if (elevation > 85) return 0;
  const tanE = Math.tan(rad(elevation));
  let seconds: number;
  if (elevation > 5) seconds = 58.1 / tanE - 0.07 / tanE ** 3 + 0.000086 / tanE ** 5;
  else if (elevation > -0.575) seconds = 1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)));
  else seconds = -20.772 / tanE;
  return seconds / 3600;
}

function checkPlace(place: Place): void {
  const {latitude, longitude} = place;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw new RangeError(`latitude must be -90 to 90, not ${latitude}`);
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw new RangeError(`longitude must be -180 to 180, not ${longitude}`);
}

// The sun as seen from a place at an instant (UTC milliseconds).
export function sunPosition(place: Place, utcMs: number): SunPosition {
  checkPlace(place);
  if (!Number.isFinite(utcMs)) throw new RangeError(`not an instant: ${utcMs}`);
  const {declination, equationOfTime} = solarTerms(utcMs);
  const minutesOfDay = (((utcMs % DAY_MS) + DAY_MS) % DAY_MS) / 60_000;
  // The sun's hour angle: 0 at local solar noon, positive in the afternoon.
  const trueSolarMinutes = wrap360((minutesOfDay + equationOfTime + 4 * place.longitude) / 4) * 4;
  const hourAngle = rad(trueSolarMinutes / 4 - 180);
  const lat = rad(place.latitude);
  const dec = rad(declination);
  const sinElevation = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hourAngle);
  const elevation = deg(Math.asin(Math.max(-1, Math.min(1, sinElevation))));
  // Measured from south, westward (Meeus 13.5), then turned to from north.
  const fromSouth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat));
  return {elevation, apparentElevation: elevation + refraction(elevation), azimuth: wrap360(deg(fromSouth) + 180)};
}

// The elevation, geometric, at which the top of the sun meets a sea-level
// horizon: half a degree of refraction and the sun's radius below it (the
// 90.833 degrees from the zenith that almanacs use).
const HORIZON = -0.833;
const HALF_DAY_MS = DAY_MS / 2;

// The sun's day at a place: its solar noon nearest noon on that calendar date
// at that longitude, the sunrise in the half day before it and the sunset in
// the half day after it, as the top of the sun crosses the horizon. UTC
// throughout. Within each half day the sun only climbs (before noon) or only
// sinks (after it), so each crossing is found by halving the interval it lies
// in, with the sun's own position at each instant: near the polar circles a
// day can have a sunrise and no sunset, or the reverse.
export function sunDay(place: Place, date: {year: number; month: number; day: number}): SunDay {
  checkPlace(place);
  const midnight = Date.UTC(date.year, date.month - 1, date.day);
  if (!Number.isFinite(midnight)) throw new RangeError(`not a date: ${JSON.stringify(date)}`);
  // Noon from the equation of time, taken again at the noon it gives.
  const noonAt = (around: number) => midnight + (720 - 4 * place.longitude - solarTerms(around).equationOfTime) * 60_000;
  const solarNoon = noonAt(noonAt(midnight + (720 - 4 * place.longitude) * 60_000));
  const above = (at: number) => sunPosition(place, at).elevation - HORIZON;
  // The crossing between the lowest point (half a day off) and noon, to the second.
  const crossing = (sign: -1 | 1): number | null => {
    let low = solarNoon + sign * HALF_DAY_MS;
    let high = solarNoon;
    if (above(high) <= 0 || above(low) > 0) return null;
    while (Math.abs(high - low) > 1000) {
      const middle = (low + high) / 2;
      if (above(middle) > 0) high = middle;
      else low = middle;
    }
    return Math.round((low + high) / 2);
  };
  const sunrise = crossing(-1);
  const sunset = crossing(1);
  const polar = sunrise === null && sunset === null ? (above(solarNoon) > 0 ? "day" : "night") : null;
  return {sunrise, sunset, solarNoon, polar};
}
