import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GuiaInstalarIphone } from './InstalarApp';
import { ProvedorFeedback } from '@/components/ui/Feedback';

const UA_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const UA_INSTAGRAM = `${UA_SAFARI} Instagram 350.0`;

function usarNavegador(ua: string) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
}

afterEach(() => vi.restoreAllMocks());

describe('guia de instalação no iPhone', () => {
  it('no Safari mostra os 4 passos do ⋯ e fecha no Entendi', async () => {
    usarNavegador(UA_SAFARI);
    const fechar = vi.fn();
    render(<GuiaInstalarIphone aoFechar={fechar} />, { wrapper: ProvedorFeedback });

    expect(screen.getByRole('dialog', { name: 'Instalar no iPhone' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByText('toque no ⋯')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Entendi' }));
    expect(fechar).toHaveBeenCalled();
  });

  it('dentro do Instagram/Facebook pede para abrir no Safari', () => {
    usarNavegador(UA_INSTAGRAM);
    render(<GuiaInstalarIphone aoFechar={() => {}} />, { wrapper: ProvedorFeedback });
    expect(screen.getByRole('button', { name: /Copiar o link/ })).toBeInTheDocument();
    expect(screen.queryByText('toque no ⋯')).not.toBeInTheDocument();
  });
});
