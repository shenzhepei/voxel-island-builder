import { GameScene } from "./scene/GameScene";
import { Hud } from "./ui/Hud";

export default function App() {
  return (
    <main className="app-shell">
      <GameScene />
      <Hud />
    </main>
  );
}
