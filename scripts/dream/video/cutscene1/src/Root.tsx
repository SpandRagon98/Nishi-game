import { Composition } from "remotion";
import { Cutscene1 } from "./Composition";
import { DURATION, FPS } from "./cues";

export const RemotionRoot: React.FC = () => {
  return <Composition id="Cutscene1" component={Cutscene1} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} />;
};
