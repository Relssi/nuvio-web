// What a player mount adds for the start of a film (B260 to B264): the dub
// switch that holds for one film, the start timer, the playing-source note for
// the problem log and the race of equal sources. One place, so the mount file
// stays small.
import { setPlayingSource } from "../../../core/diagnostics/playingSource.js";
import { resetAutoDubForFilm } from "./autoDubSwitch.js";
import { startWithRace } from "./sourceRace.js";
import {
  beginStartupTiming,
  describeHlsStartup,
  finishStartupTiming,
  markStartupStage
} from "./startupTiming.js";

export function installPlayerStartupHooks(screen, params) {
  resetAutoDubForFilm();
  beginStartupTiming(screen, params);
  screen.markStartupStage = (stage) => markStartupStage(screen, stage);
  screen.finishStartupTiming = (extras) => finishStartupTiming(screen, extras);
  screen.describeHlsStartup = describeHlsStartup;
  screen.setPlayingSource = setPlayingSource;
  screen.sourceRaceDone = false;
  screen.startWithSourceRace = (primary, options) => startWithRace(screen, primary, options);
}
