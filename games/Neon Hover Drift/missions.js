// Neon Hover Drift: the campaign. 6 chapters x 8 missions, read by main.js (window.NHD_CAMPAIGN).
//
// Places are road crossings [i, j] on the 11 x 11 road grid (0..10; 5 is the plaza, line 5 has the jump ramps).
// start: [i, j, heading in degrees] (0 = facing +Z, 90 = facing +X).
// type and goal:
//   tutorial                    - steps: drive, drift, boost, jewels
//   collect   target cells|keys - pick up n before the time runs out
//   takedown  target traffic|drones|walkers|turrets - smash n before the time runs out
//   checkpoint gates            - drive through the gates in order
//   escape    gates (one)       - reach the beacon while enemies chase you
//   boss      bosses            - defeat every boss in the list
//   drift / air                 - score as much as you can before the time runs out (stars: [1, 2, 3 star scores])
//   survive                     - last until the time runs out (stars: by hits taken)
// stars for goal missions: [seconds left for 2 stars, seconds left for 3 stars].
// enemies: { level, kinds: { drone, hunter, walker } (weights), max, rate, turrets }; level sets their speed.
window.NHD_CAMPAIGN = {
  chapters: [
    { n: 1, name: 'Downtown', look: 'day', color: '#4fd2ff', text: 'Learn the streets: drive, drift, jump and race.' },
    { n: 2, name: 'Downtown Nights', look: 'night', color: '#ff4fd8', text: 'The drones come out after dark. Boost into them.' },
    { n: 3, name: 'The Suburbs', look: 'morning', color: '#6bff7e', text: 'Quiet streets, key cards and the QuadShell walkers.' },
    { n: 4, name: 'The Rail Line', look: 'dusk', color: '#ffa64f', text: 'Turrets dig in along the monorail. Mines everywhere.' },
    { n: 5, name: 'The Storm', look: 'storm', color: '#a0b4c8', text: 'Rain, fog and hunter ships you can barely see.' },
    { n: 6, name: 'Neon Night', look: 'neon', color: '#c07bff', text: 'Everything at once, and the Overlord waits.' },
  ],
  missions: [
    // ---------- chapter 1: Downtown ----------
    { id: '1-1', title: 'First Drive', type: 'tutorial', time: 240, stars: [120, 170], start: [5, 5, 0] },
    { id: '1-2', title: 'Jewel Run', type: 'collect', target: 'cells', n: 10, time: 70, stars: [20, 35], start: [5, 5, 0] },
    { id: '1-3', title: 'Sideways', type: 'drift', time: 60, stars: [90, 170, 250], start: [5, 3, 90] },
    { id: '1-4', title: 'Gate Crasher', type: 'checkpoint', gates: [[5, 3], [3, 3], [3, 7], [7, 7], [7, 5]], time: 80, stars: [18, 30], start: [5, 5, 180] },
    { id: '1-5', title: 'Bumper Cars', type: 'takedown', target: 'traffic', n: 4, time: 75, stars: [25, 45], start: [3, 3, 0] },
    { id: '1-6', title: 'Key Hunt', type: 'collect', target: 'keys', n: 3, time: 100, stars: [30, 50], start: [5, 5, 0] },
    { id: '1-7', title: 'Lift Off', type: 'air', time: 60, stars: [2, 4, 6.5], start: [5, 5, 0] },
    { id: '1-8', title: 'Downtown Grand Prix', type: 'checkpoint', gates: [[5, 8], [8, 8], [8, 2], [2, 2], [2, 8], [5, 8]], time: 120, stars: [18, 32], start: [5, 5, 0] },

    // ---------- chapter 2: Downtown Nights ----------
    { id: '2-1', title: 'Lights Out', type: 'takedown', target: 'drones', n: 5, time: 80, stars: [25, 45], start: [5, 5, 0],
      enemies: { level: 1, kinds: { drone: 1 }, max: 5, rate: 2.5 } },
    { id: '2-2', title: 'Hold the Line', type: 'survive', time: 45, start: [5, 5, 0], enemies: { level: 2, kinds: { drone: 1 }, max: 7, rate: 2 } },
    { id: '2-3', title: 'Rush Hour', type: 'takedown', target: 'traffic', n: 10, time: 90, stars: [25, 45], start: [3, 7, 90] },
    { id: '2-4', title: 'Night Jewels', type: 'collect', target: 'cells', n: 15, time: 80, stars: [20, 35], start: [5, 5, 0],
      enemies: { level: 2, kinds: { drone: 1 }, max: 6, rate: 2.6 } },
    { id: '2-5', title: 'Neon Slide', type: 'drift', time: 75, stars: [140, 240, 340], start: [5, 3, 90], enemies: { level: 1, kinds: { drone: 1 }, max: 4, rate: 3.5 } },
    { id: '2-6', title: 'Getaway', type: 'escape', gates: [[0, 10]], time: 60, stars: [20, 30], start: [5, 5, 0],
      enemies: { level: 2, kinds: { drone: 1, hunter: 1 }, max: 8, rate: 1.6 } },
    { id: '2-7', title: 'Drone Storm', type: 'takedown', target: 'drones', n: 12, time: 100, stars: [25, 45], start: [5, 5, 0],
      enemies: { level: 3, kinds: { drone: 1, hunter: 0.4 }, max: 9, rate: 1.6 } },
    { id: '2-8', title: 'The Titan', type: 'boss', bosses: ['titan'], time: 130, stars: [45, 75], start: [5, 5, 0],
      enemies: { level: 3, kinds: { drone: 1 }, max: 4, rate: 4 } },

    // ---------- chapter 3: The Suburbs ----------
    { id: '3-1', title: 'Paper Route', type: 'collect', target: 'keys', n: 3, time: 100, stars: [30, 50], start: [1, 1, 0] },
    { id: '3-2', title: 'Ramp Day', type: 'air', time: 75, stars: [4, 7, 10], start: [5, 5, 0] },
    { id: '3-3', title: 'Block Party', type: 'checkpoint', gates: [[1, 5], [1, 9], [5, 9], [9, 9], [9, 1], [1, 1]], time: 140, stars: [20, 35], start: [1, 1, 0] },
    { id: '3-4', title: 'Walker Hunt', type: 'takedown', target: 'walkers', n: 6, time: 100, stars: [25, 45], start: [1, 1, 0],
      enemies: { level: 2, kinds: { walker: 1 }, max: 6, rate: 2.2 } },
    { id: '3-5', title: 'Lost Keys', type: 'collect', target: 'keys', n: 6, time: 140, stars: [30, 55], start: [9, 9, 180],
      enemies: { level: 3, kinds: { drone: 1, walker: 0.5 }, max: 7, rate: 2.2 } },
    { id: '3-6', title: 'Minefield', type: 'survive', time: 60, start: [1, 9, 90], enemies: { level: 3, kinds: { walker: 1, drone: 0.5 }, max: 8, rate: 1.8 } },
    { id: '3-7', title: 'Cross Town', type: 'escape', gates: [[10, 10]], time: 75, stars: [20, 32], start: [0, 0, 45],
      enemies: { level: 3, kinds: { hunter: 1, drone: 0.5 }, max: 8, rate: 1.6 } },
    { id: '3-8', title: 'The Swarm', type: 'takedown', target: 'walkers', n: 10, time: 120, stars: [25, 50], start: [5, 5, 0],
      enemies: { level: 4, kinds: { walker: 1 }, max: 9, rate: 1.5 } },

    // ---------- chapter 4: The Rail Line ----------
    { id: '4-1', title: 'Under Fire', type: 'survive', time: 45, start: [2, 2, 0], enemies: { level: 3, turrets: 3 } },
    { id: '4-2', title: 'Rail Run', type: 'checkpoint', gates: [[2, 5], [2, 8], [8, 8], [8, 2], [2, 2]], time: 110, stars: [18, 32], start: [2, 2, 0],
      enemies: { level: 3, turrets: 2 } },
    { id: '4-3', title: 'Dig Them Out', type: 'takedown', target: 'turrets', n: 4, time: 110, stars: [25, 45], start: [8, 8, 180], enemies: { level: 3, turrets: 3 } },
    { id: '4-4', title: 'Mine Sweeper', type: 'collect', target: 'cells', n: 20, time: 100, stars: [20, 40], start: [8, 2, 0],
      enemies: { level: 3, kinds: { walker: 1 }, max: 6, rate: 2.2 } },
    { id: '4-5', title: 'Drift Under Fire', type: 'drift', time: 75, stars: [160, 270, 380], start: [5, 3, 90], enemies: { level: 3, turrets: 2 } },
    { id: '4-6', title: 'Clean Sweep', type: 'takedown', target: 'drones', n: 15, time: 110, stars: [25, 45], start: [5, 5, 0],
      enemies: { level: 4, kinds: { drone: 1, hunter: 0.6, walker: 0.4 }, max: 10, rate: 1.4, turrets: 2 } },
    { id: '4-7', title: 'Last Train', type: 'escape', gates: [[10, 0]], time: 75, stars: [20, 32], start: [0, 10, 135],
      enemies: { level: 4, kinds: { hunter: 1 }, max: 8, rate: 1.4, turrets: 2 } },
    { id: '4-8', title: 'The Mothership', type: 'boss', bosses: ['mother'], time: 150, stars: [50, 85], start: [5, 5, 0],
      enemies: { level: 4, kinds: { drone: 1, hunter: 0.5 }, max: 5, rate: 3.5 } },

    // ---------- chapter 5: The Storm ----------
    { id: '5-1', title: 'Fog Lights', type: 'checkpoint', gates: [[5, 2], [2, 2], [2, 6], [6, 6], [8, 3]], time: 100, stars: [18, 30], start: [5, 5, 180],
      enemies: { level: 4, kinds: { drone: 1 }, max: 6, rate: 2.2 } },
    { id: '5-2', title: 'Eye of the Storm', type: 'survive', time: 60, start: [5, 5, 0], enemies: { level: 5, kinds: { hunter: 1, drone: 0.5 }, max: 10, rate: 1.3 } },
    { id: '5-3', title: 'Hydroplane', type: 'takedown', target: 'traffic', n: 15, time: 100, stars: [25, 45], start: [3, 7, 90],
      enemies: { level: 4, kinds: { drone: 1 }, max: 5, rate: 3 } },
    { id: '5-4', title: 'Storm Keys', type: 'collect', target: 'keys', n: 6, time: 140, stars: [30, 55], start: [5, 5, 0],
      enemies: { level: 5, kinds: { drone: 1, hunter: 0.6 }, max: 9, rate: 1.6 } },
    { id: '5-5', title: 'Thunder Jumps', type: 'air', time: 75, stars: [4, 7, 10], start: [5, 5, 0], enemies: { level: 4, kinds: { drone: 1 }, max: 5, rate: 3 } },
    { id: '5-6', title: 'Lightning Rod', type: 'takedown', target: 'drones', n: 20, time: 120, stars: [25, 45], start: [5, 5, 0],
      enemies: { level: 5, kinds: { drone: 1, hunter: 0.7, walker: 0.4 }, max: 12, rate: 1.2, turrets: 1 } },
    { id: '5-7', title: 'Run for Cover', type: 'escape', gates: [[0, 0]], time: 75, stars: [20, 32], start: [10, 10, 225],
      enemies: { level: 6, kinds: { hunter: 1 }, max: 10, rate: 1.1, turrets: 2 } },
    { id: '5-8', title: 'Double Trouble', type: 'boss', bosses: ['titan', 'mother'], time: 190, stars: [60, 100], start: [5, 5, 0],
      enemies: { level: 5, kinds: { drone: 1 }, max: 4, rate: 4 } },

    // ---------- chapter 6: Neon Night ----------
    { id: '6-1', title: 'Neon Drift', type: 'drift', time: 90, stars: [220, 340, 470], start: [5, 3, 90], enemies: { level: 5, kinds: { drone: 1, hunter: 0.4 }, max: 6, rate: 2.4 } },
    { id: '6-2', title: 'City Marathon', type: 'checkpoint', gates: [[5, 0], [0, 0], [0, 10], [10, 10], [10, 0], [5, 0]], time: 160, stars: [20, 35], start: [5, 5, 180],
      enemies: { level: 5, kinds: { drone: 1 }, max: 6, rate: 2.2 } },
    { id: '6-3', title: 'Overload', type: 'takedown', target: 'drones', n: 25, time: 130, stars: [25, 45], start: [5, 5, 0],
      enemies: { level: 6, kinds: { drone: 1, hunter: 0.8, walker: 0.5 }, max: 13, rate: 1.1 } },
    { id: '6-4', title: 'Last Stand', type: 'survive', time: 90, start: [5, 5, 0], enemies: { level: 7, kinds: { drone: 1, hunter: 0.8, walker: 0.5 }, max: 14, rate: 1, turrets: 3 } },
    { id: '6-5', title: 'Jewel Heist', type: 'collect', target: 'cells', n: 30, time: 110, stars: [20, 40], start: [5, 5, 0],
      enemies: { level: 6, kinds: { drone: 1, hunter: 0.6 }, max: 10, rate: 1.4 } },
    { id: '6-6', title: 'Through the Plaza', type: 'escape', gates: [[10, 5]], time: 60, stars: [18, 28], start: [0, 5, 90],
      enemies: { level: 7, kinds: { hunter: 1 }, max: 10, rate: 1, turrets: 2 } },
    { id: '6-7', title: 'Total Chaos', type: 'takedown', target: 'traffic', n: 20, time: 110, stars: [25, 45], start: [3, 7, 90],
      enemies: { level: 6, kinds: { drone: 1, hunter: 0.6, walker: 0.4 }, max: 10, rate: 1.4, turrets: 2 } },
    { id: '6-8', title: 'The Overlord', type: 'boss', bosses: ['overlord', 'titan'], time: 220, stars: [70, 120], start: [5, 5, 0],
      enemies: { level: 7, kinds: { drone: 1, hunter: 0.5 }, max: 5, rate: 3.5 } },
  ],
};
