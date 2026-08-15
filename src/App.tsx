import { GameScene } from "./scene/GameScene";
import { Hud } from "./ui/Hud";
import "./i18n";

export default function App() {
  return (
    <main className="app-shell">
      <GameScene />
      <Hud />
    </main>
  );
}
