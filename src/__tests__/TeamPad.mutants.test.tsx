import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TeamPad from '../components/TeamPad';
import { TEAM_GAMES, type TeamGameId } from './helpers/padRules';
import { emptyTurn, freshSave, type TeamSave } from '../utils/teamPad';

vi.mock('../client/tableSound', () => ({ playEnd: vi.fn(), playFanfare: vi.fn(), unlockSound: vi.fn(() => true) }));

function renderPad(game: TeamGameId, over: Partial<TeamSave>) {
  const rules = TEAM_GAMES[game];
  const save = { ...freshSave(rules), ...over };
  save.draft = over.draft ?? emptyTurn(rules, save.two);
  localStorage.setItem(`gameroom:score:${game}`, JSON.stringify(save));
  return render(
    <MemoryRouter>
      <TeamPad game={game} rules={TEAM_GAMES[game]} />
    </MemoryRouter>,
  );
}
const pill = (name: string) => screen.getByLabelText((label) => label.startsWith(`${name}: `)).parentElement!;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('TeamPad crown, exactly', () => {
  it('crowns nobody while the game is still on, whoever leads', () => {
    renderPad('taboo', { turns: 2, names: ['Owls', 'Cats'], log: [[4, 0]] });
    expect(pill('Owls').querySelector('svg')).toBeNull();
    expect(pill('Cats').querySelector('svg')).toBeNull();
  });

  it('crowns nobody at the end of a two-player game, which has no winning team', () => {
    renderPad('poetry-for-neanderthals', {
      two: true,
      turns: 1,
      names: ['Ann', 'Bo'],
      log: [
        [3, 0, 0],
        [0, 0, 0],
      ],
    });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(pill('Ann').querySelector('svg')).toBeNull();
    expect(pill('Bo').querySelector('svg')).toBeNull();
  });
});
