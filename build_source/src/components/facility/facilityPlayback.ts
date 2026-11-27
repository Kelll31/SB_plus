import { clampProgress, tourChapters } from './facilityTour';

const shotTimings = [
  [0, 800],
  [8100, 1500],
  [16100, 2300],
  [25200, 2300],
  [34300, 2000],
  [46800, 1200],
] as const;

export const TOUR_DURATION_MS = shotTimings[5][0] + shotTimings[5][1];
export const REPLAY_PROGRESS = .999;

const shots = tourChapters.map(({ progress }, index) => {
  const [arrival, hold] = shotTimings[index];
  return { progress, arrival, departure: arrival + hold };
});

// Zero velocity and acceleration at both ends lets the camera rest at each authored view.
function smoothTravel(t: number) {
  const p = clampProgress(t);
  return p ** 3 * (p * (p * 6 - 15) + 10);
}

export function tourProgressAt(elapsed: number) {
  const time = Number.isNaN(elapsed) ? 0 : elapsed;
  const upcoming = shots.findIndex(shot => time < shot.arrival);
  if (upcoming === 0) return 0;
  if (upcoming === -1) return 1;
  const from = shots[upcoming - 1], to = shots[upcoming];
  const t = (time - from.departure) / (to.arrival - from.departure);
  return from.progress + (to.progress - from.progress) * smoothTravel(t);
}

function tourTimeAt(progress: number) {
  const upcoming = shots.findIndex(shot => progress <= shot.progress);
  if (upcoming < 1) return 0;
  if (progress === shots[upcoming].progress) return shots[upcoming].arrival;
  let from = shots[upcoming - 1].departure;
  let to: number = shots[upcoming].arrival;
  for (let i = 0; i < 26; i++) {
    const middle = (from + to) / 2;
    if (tourProgressAt(middle) < progress) from = middle;
    else to = middle;
  }
  return (from + to) / 2;
}

export function createFlightPlayback(position: number) {
  const initial = clampProgress(position);
  const replay = initial >= REPLAY_PROGRESS;
  const start = replay ? 0 : tourTimeAt(initial);
  return {
    replay,
    duration: TOUR_DURATION_MS - start,
    at: (elapsed: number) => tourProgressAt(start + elapsed),
  };
}
