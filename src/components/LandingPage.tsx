import { AirHockeyGame } from './game/AirHockeyGame';
import './LandingPage.css';

export function LandingPage() {
  return (
    <main className="landing-page">
      <section className="game-stage" aria-labelledby="game-title">
        <header className="page-header">
          <div>
            <p className="eyebrow">Best of 3 · First to 3 goals</p>
            <h1 id="game-title">Air Hockey Arena</h1>
          </div>
          <p className="game-info">
            Click the table to lock aim. Move the mouse to drive the cyan
            paddle. Press Esc to release.
          </p>
        </header>
        <AirHockeyGame />
      </section>
    </main>
  );
}
